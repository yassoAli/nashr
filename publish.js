#!/usr/bin/env node
'use strict';
/*
 * ناشر — منفّذ النشر (بيشتغل جوه GitHub Actions)
 * إعداد ياسر المهندس
 *
 * بيقرا posts.json، بينشر البوستات اللي ميعادها جه، وبيكتب النتيجة تاني في نفس الملف.
 * التوكنات بتيجي من GitHub Secrets (متغيرات بيئة) — مش موجودة في الكود ولا في الملف.
 */

const fs = require('fs');
const path = require('path');

// لو الملف في scripts/ → جذر الريبو هو الأب، ولو في الجذر → هو نفسه
const ROOT = path.basename(__dirname) === 'scripts' ? path.resolve(__dirname, '..') : __dirname;
const POSTS_FILE = path.join(ROOT, 'posts.json');
const MEDIA_DIR = path.join(ROOT, 'media');

const GRAPH_VERSION = process.env.GRAPH_VERSION || 'v27.0';
const LI_VERSION = process.env.LI_VERSION || '202601';

class ChannelError extends Error {
  constructor(ar, raw) { super(ar); this.ar = ar; this.raw = raw || ''; }
}

async function jfetch(url, opts = {}, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, Object.assign({}, opts, { signal: ctrl.signal }));
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) {}
    return { ok: res.ok, status: res.status, json, text, headers: res.headers };
  } catch (e) {
    if (e.name === 'AbortError') throw new ChannelError('السيرفر ماردّش في الوقت المناسب (٣٠ ثانية).', 'timeout');
    throw new ChannelError('مش قادر أوصل للسيرفر: ' + e.message, e.message);
  } finally { clearTimeout(timer); }
}

/* ------------------------------- تيليجرام ------------------------------- */

function telegramError(r) {
  const desc = (r.json && r.json.description) || r.text || '';
  const d = String(desc).toLowerCase();
  if (r.status === 401) return new ChannelError('التوكن غلط أو البوت اتحذف. هات توكن جديد من @BotFather.', desc);
  if (d.includes('chat not found')) return new ChannelError('الـ Chat ID غلط، أو البوت مش عضو في القناة/الجروب.', desc);
  if (d.includes('not enough rights') || d.includes('have no rights')) return new ChannelError('البوت مش أدمن أو مش معاه صلاحية نشر.', desc);
  if (d.includes('bot was blocked')) return new ChannelError('البوت محظور.', desc);
  if (r.status === 429) return new ChannelError('تيليجرام بيمنع الإرسال مؤقتًا (Rate limit).', desc);
  return new ChannelError('تيليجرام رفض الطلب: ' + desc.slice(0, 200), desc);
}

async function telegramPublish(post, env) {
  const token = env.TELEGRAM_BOT_TOKEN, chat = env.TELEGRAM_CHAT_ID;
  if (!token || !chat) throw new ChannelError('تيليجرام مش متظبط: ناقص TELEGRAM_BOT_TOKEN أو TELEGRAM_CHAT_ID في Secrets الريبو.');
  const base = `https://api.telegram.org/bot${token}`;
  const imgs = post.images || [];
  const CAPTION_MAX = 1024;

  if (!imgs.length) {
    const r = await jfetch(`${base}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: post.text })
    });
    if (!r.ok) throw telegramError(r);
    return { ref: String(r.json.result.message_id), note: 'رسالة نصية' };
  }

  const filePath = (f) => path.join(MEDIA_DIR, f.file);
  if (imgs.length === 1) {
    const fd = new FormData();
    fd.append('chat_id', chat);
    const buf = fs.readFileSync(filePath(imgs[0]));
    fd.append('photo', new Blob([buf], { type: imgs[0].mime || 'image/jpeg' }), imgs[0].name || 'photo.jpg');
    const long = post.text && post.text.length > CAPTION_MAX;
    if (!long) fd.append('caption', post.text || '');
    const r = await jfetch(`${base}/sendPhoto`, { method: 'POST', body: fd });
    if (!r.ok) throw telegramError(r);
    if (long) {
      const r2 = await jfetch(`${base}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: post.text })
      });
      if (!r2.ok) throw telegramError(r2);
    }
    return { ref: String(r.json.result.message_id), note: long ? 'صورة + النص في رسالة' : 'صورة' };
  }

  const group = imgs.slice(0, 10);
  const fd = new FormData();
  fd.append('chat_id', chat);
  const media = group.map((f, i) => {
    const buf = fs.readFileSync(filePath(f));
    fd.append(`file${i}`, new Blob([buf], { type: f.mime || 'image/jpeg' }), f.name || `photo${i}.jpg`);
    const item = { type: 'photo', media: `attach://file${i}` };
    if (i === 0 && post.text && post.text.length <= CAPTION_MAX) item.caption = post.text;
    return item;
  });
  fd.append('media', JSON.stringify(media));
  const r = await jfetch(`${base}/sendMediaGroup`, { method: 'POST', body: fd });
  if (!r.ok) throw telegramError(r);
  if (post.text && post.text.length > CAPTION_MAX) {
    const r2 = await jfetch(`${base}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: post.text })
    });
    if (!r2.ok) throw telegramError(r2);
  }
  return { ref: String(r.json.result[0].message_id), note: `${group.length} صور` };
}

/* ------------------------------- بينترست ------------------------------- */

function pinterestError(r) {
  const raw = (r.json && (r.json.message || JSON.stringify(r.json))) || r.text || '';
  const d = String(raw).toLowerCase();
  if (r.status === 401) return new ChannelError('توكن بينترست غلط أو منتهي.', raw);
  if (r.status === 403) return new ChannelError('التوكن مش معاه صلاحية pins:write / boards:write.', raw);
  if (d.includes('board not found')) return new ChannelError('الـ Board ID غلط أو مش بتاعك.', raw);
  if (r.status === 429) return new ChannelError('بينترست بيمنع الطلبات مؤقتًا (Rate limit).', raw);
  return new ChannelError('بينترست رفض الطلب: ' + String(raw).slice(0, 200), raw);
}

async function pinterestPublish(post, env) {
  const token = env.PINTEREST_TOKEN, board = env.PINTEREST_BOARD_ID;
  if (!token || !board) throw new ChannelError('بينترست مش متظبط: ناقص PINTEREST_TOKEN أو PINTEREST_BOARD_ID في Secrets الريبو.');
  const imgs = post.images || [];
  if (!imgs.length) throw new ChannelError('بينترست لازم صورة مع كل بين. ارفع صورة مع البوست.');
  const file = imgs[0];
  const buf = fs.readFileSync(path.join(MEDIA_DIR, file.file));
  const body = {
    board_id: String(board),
    title: (post.title || post.text || '').slice(0, 100),
    description: (post.text || '').slice(0, 800),
    media_source: { source_type: 'image_base64', content_type: file.mime || 'image/jpeg', data: buf.toString('base64') }
  };
  if (post.link) body.link = post.link;
  const r = await jfetch('https://api.pinterest.com/v5/pins', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }, 60000);
  if (!r.ok) throw pinterestError(r);
  return { ref: String(r.json.id || ''), note: 'بين' };
}

/* ------------------------------- لينكد إن ------------------------------- */

function liError(r) {
  const raw = (r.json && (r.json.message || JSON.stringify(r.json))) || r.text || '';
  if (r.status === 401) return new ChannelError('توكن لينكد إن غلط أو منتهي (بيخلص بعد ٦٠ يوم).', raw);
  if (r.status === 403) return new ChannelError('التوكن مش معاه صلاحية w_member_social / w_organization_social.', raw);
  return new ChannelError('لينكد إن رفض الطلب: ' + String(raw).slice(0, 200), raw);
}

async function linkedinPublish(post, env) {
  const token = env.LINKEDIN_TOKEN, author = env.LINKEDIN_AUTHOR;
  if (!token || !author) throw new ChannelError('لينكد إن مش متظبط: ناقص LINKEDIN_TOKEN أو LINKEDIN_AUTHOR في Secrets الريبو.');
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-Restli-Protocol-Version': '2.0.0',
    'Linkedin-Version': LI_VERSION
  };
  const body = {
    author,
    commentary: (post.text || '').slice(0, 3000),
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false
  };
  const imgs = post.images || [];
  if (imgs.length) {
    const init = await jfetch('https://api.linkedin.com/rest/images?action=initializeUpload', {
      method: 'POST', headers, body: JSON.stringify({ initializeUploadRequest: { owner: author } })
    });
    if (!init.ok) throw liError(init);
    const val = init.json.value || {};
    const buf = fs.readFileSync(path.join(MEDIA_DIR, imgs[0].file));
    const up = await jfetch(val.uploadUrl, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
      body: buf
    }, 60000);
    if (!up.ok) throw new ChannelError('رفع الصورة على لينكد إن فشل (كود ' + up.status + ').', up.text);
    body.content = { media: { id: val.image, title: (post.title || 'صورة').slice(0, 100) } };
  }
  const r = await jfetch('https://api.linkedin.com/rest/posts', { method: 'POST', headers, body: JSON.stringify(body) });
  if (!r.ok) throw liError(r);
  return { ref: r.headers.get('x-restli-id') || '', note: imgs.length ? 'بوست بصورة' : 'بوست نصي' };
}

/* ------------------------------- فيسبوك ------------------------------- */

function fbError(r) {
  const e = (r.json && r.json.error) || {};
  const raw = e.message || r.text || '';
  const d = String(raw).toLowerCase();
  if (e.code === 190 || d.includes('session has expired')) return new ChannelError('توكن فيسبوك غلط أو منتهي. اعمل Page Token جديد ومتنساش تمدده.', raw);
  if (e.code === 200 || e.code === 10) return new ChannelError('التوكن مش معاه صلاحية pages_manage_posts.', raw);
  if (e.code === 100) return new ChannelError('Page ID أو بيانات الطلب غلط: ' + raw.slice(0, 160), raw);
  return new ChannelError('فيسبوك رفض الطلب: ' + String(raw).slice(0, 200), raw);
}

async function facebookPublish(post, env) {
  const pageId = env.FACEBOOK_PAGE_ID, token = env.FACEBOOK_PAGE_TOKEN;
  if (!pageId || !token) throw new ChannelError('فيسبوك مش متظبط: ناقص FACEBOOK_PAGE_ID أو FACEBOOK_PAGE_TOKEN في Secrets الريبو.');
  const base = `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}`;
  const imgs = post.images || [];
  if (!imgs.length) {
    const r = await jfetch(`${base}/feed`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: post.text, access_token: token })
    });
    if (!r.ok) throw fbError(r);
    return { ref: r.json.id, note: 'بوست نصي' };
  }
  if (imgs.length === 1) {
    const fd = new FormData();
    fd.append('message', post.text || '');
    fd.append('access_token', token);
    const buf = fs.readFileSync(path.join(MEDIA_DIR, imgs[0].file));
    fd.append('source', new Blob([buf], { type: imgs[0].mime || 'image/jpeg' }), imgs[0].name || 'photo.jpg');
    const r = await jfetch(`${base}/photos`, { method: 'POST', body: fd }, 60000);
    if (!r.ok) throw fbError(r);
    return { ref: r.json.post_id || r.json.id, note: 'صورة' };
  }
  const ids = [];
  for (const f of imgs.slice(0, 10)) {
    const fd = new FormData();
    fd.append('published', 'false');
    fd.append('access_token', token);
    const buf = fs.readFileSync(path.join(MEDIA_DIR, f.file));
    fd.append('source', new Blob([buf], { type: f.mime || 'image/jpeg' }), f.name || 'photo.jpg');
    const r = await jfetch(`${base}/photos`, { method: 'POST', body: fd }, 60000);
    if (!r.ok) throw fbError(r);
    ids.push(r.json.id);
  }
  const body = { message: post.text || '', access_token: token };
  ids.forEach((id, i) => { body[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id }); });
  const r = await jfetch(`${base}/feed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw fbError(r);
  return { ref: r.json.id, note: `${ids.length} صور` };
}

/* ------------------------- قناة الاختبار (تحقق فقط) ------------------------- */

async function testPublish(post, env) {
  const url = env.TEST_WEBHOOK;
  if (!url) throw new ChannelError('قناة الاختبار مش متظبطة (ناقص TEST_WEBHOOK).');
  const r = await jfetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: post.id, text: post.text, at: new Date().toISOString() })
  });
  if (!r.ok) throw new ChannelError('قناة الاختبار رجّعت ' + r.status, r.text);
  return { ref: 'test-' + (r.json && (r.json.id || r.json.uuid) || Date.now()), note: 'اختبار' };
}

const IMPL = {
  telegram: telegramPublish,
  pinterest: pinterestPublish,
  linkedin: linkedinPublish,
  facebook: facebookPublish,
  test: testPublish
};

/* --------------------------------- التشغيل --------------------------------- */

function readPosts() {
  if (!fs.existsSync(POSTS_FILE)) return { posts: [] };
  try { return JSON.parse(fs.readFileSync(POSTS_FILE, 'utf8')); }
  catch (e) { console.error('posts.json مش مقروء:', e.message); process.exit(1); }
}

async function main() {
  const db = readPosts();
  const now = Date.now();
  const due = (db.posts || []).filter(p =>
    p.status === 'pending' && p.dueAt && new Date(p.dueAt).getTime() <= now
  );
  console.log(`[ناشر] ${(db.posts || []).length} بوست في القائمة · ${due.length} جاهز للنشر`);
  if (!due.length) return;

  let changed = false;
  for (const post of due) {
    post.status = 'sending';
    post.startedAt = new Date().toISOString();
    post.results = post.results || {};
    for (const ch of post.channels) {
      const impl = IMPL[ch];
      if (!impl) { post.results[ch] = { ok: false, error: 'قناة غير معروفة: ' + ch }; continue; }
      try {
        const out = await impl(post, process.env);
        post.results[ch] = { ok: true, ref: out.ref || '', note: out.note || '', at: new Date().toISOString() };
        console.log(`  ✓ ${post.id} → ${ch} (${out.ref || 'ok'})`);
      } catch (e) {
        post.results[ch] = { ok: false, error: e.ar || e.message || 'خطأ', raw: (e.raw || '').slice(0, 300), at: new Date().toISOString() };
        console.log(`  ✗ ${post.id} → ${ch}: ${e.ar || e.message}`);
      }
    }
    const vals = post.channels.map(c => post.results[c]).filter(Boolean);
    const okCount = vals.filter(v => v.ok).length;
    post.status = okCount === post.channels.length ? 'done' : (okCount === 0 ? 'failed' : 'partial');
    post.finishedAt = new Date().toISOString();
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(POSTS_FILE, JSON.stringify(db, null, 2) + '\n');
    console.log('[ناشر] اتحدثت حالة المنشورات في posts.json');
  }
}

main().catch(e => { console.error('فشل التنفيذ:', e); process.exit(1); });
