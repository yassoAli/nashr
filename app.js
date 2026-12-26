'use strict';

/* ================= ناشر — لوحة ثابتة على GitHub Pages ================= */

const TZ = 'Africa/Cairo';
const DEFAULTS = { owner: 'yassoAli', repo: 'nashr', branch: 'main' };
const CHANNELS = [
  { id: 'telegram', label: 'تيليجرام', icon: '✈', color: '#2AABEE' },
  { id: 'pinterest', label: 'بينترست', icon: 'P', color: '#E60023' },
  { id: 'linkedin', label: 'لينكد إن', icon: 'in', color: '#0A66C2' },
  { id: 'facebook', label: 'فيسبوك بيج', icon: 'f', color: '#1877F2' }
];

const SECRETS_GUIDE = {
  telegram: {
    names: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
    steps: [
      'افتح @BotFather → /newbot → اختار اسم ويوزرنيم، هيبعتلك التوكن → حطه في TELEGRAM_BOT_TOKEN.',
      'ضيف البوت أدمن في القناة (صلاحية نشر).',
      'Chat ID: حط @اسم_القناة، أو هات الرقم من @userinfobot (القنوات بتبدأ بـ -100) → TELEGRAM_CHAT_ID.'
    ],
    limits: 'نص ٤٠٩٦ حرف · صورة واحدة مع كابشن ١٠٢٤ حرف · لحد ١٠ صور'
  },
  pinterest: {
    names: ['PINTEREST_TOKEN', 'PINTEREST_BOARD_ID'],
    steps: [
      'developers.pinterest.com → My apps → Create app (Standard access).',
      'Generate token بالصلاحيات: pins:write, boards:read, boards:write → PINTEREST_TOKEN.',
      'Board ID: الرقم اللي في آخر لينك البورد → PINTEREST_BOARD_ID.'
    ],
    limits: 'كل بين لازم صورة · عنوان ١٠٠ حرف · وصف ٨٠٠ حرف'
  },
  linkedin: {
    names: ['LINKEDIN_TOKEN', 'LINKEDIN_AUTHOR'],
    steps: [
      'linkedin.com/developers → Create app → اطلب "Share on LinkedIn" + "Sign in with LinkedIn using OpenID Connect".',
      'Auth → OAuth 2.0 tools → Create token بصلاحيات openid, profile, w_member_social (+ w_organization_social للصفحة) → LINKEDIN_TOKEN.',
      'LINKEDIN_AUTHOR: للنشر باسمك حط urn:li:person:<رقم حسابك>، وللصفحة urn:li:organization:<رقم الصفحة>.',
      'التوكن بيعيش ٦٠ يوم — جدّده قبل ما يخلص.'
    ],
    limits: 'نص ٣٠٠٠ حرف · صورة واحدة'
  },
  facebook: {
    names: ['FACEBOOK_PAGE_ID', 'FACEBOOK_PAGE_TOKEN'],
    steps: [
      'developers.facebook.com/tools/explorer → اختار تطبيقك → Get Page Access Token لصفحتك.',
      'فعّل pages_manage_posts و pages_read_engagement، ومدّد التوكن من Access Token Debugger (Extend) → FACEBOOK_PAGE_TOKEN.',
      'Page ID من About الصفحة → FACEBOOK_PAGE_ID.'
    ],
    limits: 'نص طويل · صور متعددة'
  }
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const escapeAttr = escapeHtml;

function fmtTime(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(iso));
}
function fmtFull(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: TZ, weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(iso));
}
function num(n) { return new Intl.NumberFormat('en-US').format(n || 0); }

function toast(msg, kind) {
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || '');
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), kind === 'bad' ? 8000 : 4500);
}

/* ------------------------------ الحالة ------------------------------ */

let cfg = { owner: DEFAULTS.owner, repo: DEFAULTS.repo, branch: DEFAULTS.branch, pat: '' };
let posts = [];
let sha = null;
let images = [];
let selected = new Set();
let loaded = false;

function loadCfg() {
  try {
    const raw = localStorage.getItem('nashr.cfg');
    if (raw) cfg = Object.assign(cfg, JSON.parse(raw));
  } catch (e) {}
  $('#cfg-owner').value = cfg.owner || '';
  $('#cfg-repo').value = cfg.repo || '';
  $('#cfg-branch').value = cfg.branch || '';
  $('#cfg-pat').value = '';
  if (cfg.pat) $('#cfg-pat').placeholder = '•••••• محفوظ — سيب الحقل فاضي لو مش عايز تغيّره';
}
function saveCfg() {
  const patInput = $('#cfg-pat').value.trim();
  if (patInput) cfg.pat = patInput;
  cfg.owner = $('#cfg-owner').value.trim() || DEFAULTS.owner;
  cfg.repo = $('#cfg-repo').value.trim() || DEFAULTS.repo;
  cfg.branch = $('#cfg-branch').value.trim() || DEFAULTS.branch;
  localStorage.setItem('nashr.cfg', JSON.stringify(cfg));
}

const apiBase = () => `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/posts.json`;
const rawBase = () => `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch}/posts.json`;
const repoUrl = () => `https://github.com/${cfg.owner}/${cfg.repo}`;
const secretsUrl = () => `${repoUrl()}/settings/secrets/actions`;

function headers() {
  const h = { Accept: 'application/vnd.github+json' };
  if (cfg.pat) h.Authorization = 'Bearer ' + cfg.pat;
  return h;
}
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

async function loadPosts() {
  try {
    if (cfg.pat) {
      const res = await fetch(`${apiBase()}?ref=${encodeURIComponent(cfg.branch)}`, { headers: headers() });
      if (res.ok) {
        const data = await res.json();
        sha = data.sha;
        posts = JSON.parse(b64decode(data.content) || '{"posts":[]}').posts || [];
        loaded = true;
        return true;
      }
      if (res.status === 401 || res.status === 403) toast('التوكن مرفوض — شوف الإعداد.', 'bad');
    }
    const res2 = await fetch(rawBase() + '?t=' + Date.now());
    if (res2.ok) {
      posts = (await res2.json()).posts || [];
      loaded = true;
      sha = null;
      return true;
    }
    if (res2.status === 404) { posts = []; loaded = true; return true; }
    toast('مش قادر أقرا posts.json (كود ' + res2.status + ').', 'bad');
  } catch (e) {
    toast('مش قادر أوصل لجيت هاب: ' + e.message, 'bad');
  }
  return false;
}

async function writePosts(nextPosts, message) {
  if (!cfg.pat) throw new Error('محتاج GitHub Token في الإعداد عشان تكتب في الريبو.');
  if (!sha) await loadPosts();
  const body = {
    message: message || 'تحديث المنشورات',
    content: b64encode(JSON.stringify({ posts: nextPosts }, null, 2) + '\n'),
    branch: cfg.branch
  };
  if (sha) body.sha = sha;
  const res = await fetch(apiBase(), { method: 'PUT', headers: headers(), body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('جيت هاب رفض الحفظ: ' + (data.message || res.status));
  sha = data.content && data.content.sha;
  posts = nextPosts;
  return true;
}

async function uploadImage(file, name) {
  if (!cfg.pat) return null;
  const path = `media/${name}`;
  const body = {
    message: 'صورة للبوست',
    content: b64encode(String(file.dataUrl).split(',')[1]),
    branch: cfg.branch
  };
  const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${path}`, {
    method: 'PUT', headers: headers(), body: JSON.stringify(body)
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error('رفع الصورة فشل: ' + (d.message || res.status));
  }
  return { file: name, mime: file.mime, name: file.name };
}

/* ------------------------------ العرض ------------------------------ */

function renderMode() {
  const ok = !!cfg.pat;
  $('#mode-text').textContent = ok ? 'متوصل بالريبو' : 'قراءة فقط';
  $('#mode-pill').style.borderColor = ok ? '#cfe6f8' : '#f0d6d3';
  $('#mode-pill').style.background = ok ? '#f1f7fe' : '#fdf0ef';
  $('#mode-pill').style.color = ok ? 'var(--accent-d)' : 'var(--bad)';
  $('#mode-pill').querySelector('.dot').style.background = ok ? 'var(--ok)' : 'var(--warn)';
  $('#queue-hint').textContent = `${cfg.owner}/${cfg.repo} · ${loaded ? posts.length + ' بوست' : 'بيتحمّل…'}`;
}

function renderStats() {
  const pending = posts.filter(p => p.status === 'pending');
  $('#st-pending').textContent = num(pending.length);
  $('#st-done').textContent = num(posts.filter(p => p.status === 'done').length);
  $('#st-failed').textContent = num(posts.filter(p => p.status === 'failed' || p.status === 'partial').length);
  const next = pending.filter(p => p.dueAt).sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
  $('#st-next').textContent = next ? fmtTime(next.dueAt) : '—';
  $('#next-note').textContent = next ? 'الجاي: ' + fmtFull(next.dueAt) : 'مفيش حاجة مجدولة.';
}

function renderChips() {
  const box = $('#channel-chips');
  box.innerHTML = '';
  CHANNELS.forEach(ch => {
    const el = document.createElement('div');
    const on = selected.has(ch.id);
    el.className = 'chip ' + (on ? 'on' : 'off');
    el.innerHTML = `<span class="ic" style="background:${ch.color}">${ch.icon}</span><span>${ch.label}</span>`;
    el.onclick = () => { if (on) selected.delete(ch.id); else selected.add(ch.id); renderChips(); };
    box.appendChild(el);
  });
}

const STATUS_AR = { pending: 'منتظر', done: 'تم', failed: 'فشل', partial: 'نجح جزئيًا', sending: 'بيتنشر…' };

function renderPosts() {
  const box = $('#posts');
  if (!loaded) { box.innerHTML = '<div class="empty">بيتحمّل…</div>'; return; }
  if (!posts.length) { box.innerHTML = '<div class="empty">مفيش منشورات لسه. اكتب أول بوست فوق.</div>'; return; }
  const sorted = posts.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  box.innerHTML = '';
  sorted.forEach(p => {
    const el = document.createElement('div');
    el.className = 'post';
    const chBadges = p.channels.map(id => {
      const ch = CHANNELS.find(c => c.id === id) || { label: id };
      const r = (p.results || {})[id];
      const cls = r ? (r.ok ? 'ok' : 'bad') : '';
      const ttl = r ? (r.ok ? 'تم · ' + (r.note || '') : r.error || 'فشل') : 'لسه';
      return `<span class="ch-badge ${cls}" title="${escapeAttr(ttl)}"><i></i>${ch.label}</span>`;
    }).join('');
    const errs = p.channels
      .map(id => { const r = (p.results || {})[id]; return r && !r.ok ? `${(CHANNELS.find(c => c.id === id) || {}).label || id}: ${r.error}` : ''; })
      .filter(Boolean);
    const when = p.status === 'pending' ? 'مجدول: ' + fmtFull(p.dueAt) : 'اتنشر: ' + fmtTime(p.finishedAt || p.startedAt);
    const imgs = (p.images || []).slice(0, 4).map(im =>
      `<img src="media/${encodeURIComponent(im.file)}" alt="">`).join('');

    el.innerHTML = `
      <div>
        <div class="post-text">${escapeHtml(p.text || '(بدون نص)')}</div>
        ${imgs ? `<div class="post-thumbs">${imgs}</div>` : ''}
        <div class="post-meta">
          <span class="badge ${p.status}">${STATUS_AR[p.status] || p.status}</span>
          <span>${when}</span><span>·</span>${chBadges}
        </div>
        ${errs.length ? `<div class="post-err">${errs.map(escapeHtml).join('<br>')}</div>` : ''}
      </div>
      <div class="post-actions">
        ${p.status === 'pending' ? `<button class="btn small" data-now="${p.id}">انشر دلوقتي</button>` : ''}
        ${p.status !== 'sending' ? `<button class="btn small danger" data-del="${p.id}">حذف من القائمة</button>` : ''}
      </div>`;
    box.appendChild(el);
  });

  $$('[data-now]', box).forEach(b => b.onclick = async () => {
    const post = posts.find(x => x.id === b.dataset.now);
    if (!post) return;
    b.disabled = true;
    post.dueAt = new Date().toISOString();
    try {
      await writePosts(posts, 'تقديم ميعاد بوست للنشر الآن');
      await dispatchRun();
      toast('اتنشر الطلب — هيتنفذ في أول دورة (خلال ٥ دقايق تقريبًا).', 'ok');
      renderAll();
    } catch (e) { toast(e.message, 'bad'); b.disabled = false; }
  });

  $$('[data-del]', box).forEach(b => b.onclick = async () => {
    if (!confirm('تحذف البوست من القائمة؟ (البوست اللي اتنشر خلاص على المنصة مش بيتحذف)')) return;
    try {
      await writePosts(posts.filter(x => x.id !== b.dataset.del), 'حذف بوست من القائمة');
      toast('اتحذف من القائمة');
      renderAll();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

async function dispatchRun() {
  if (!cfg.pat) return false;
  try {
    const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/actions/workflows/publish.yml/dispatches`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ ref: cfg.branch })
    });
    return res.ok || res.status === 204;
  } catch (e) { return false; }
}

function renderChannels() {
  const grid = $('#channels-grid');
  grid.innerHTML = '';
  CHANNELS.forEach(ch => {
    const g = SECRETS_GUIDE[ch.id];
    const card = document.createElement('div');
    card.className = 'card chan';
    card.innerHTML = `
      <div class="chan-head">
        <div class="chan-ic" style="background:${ch.color}">${ch.icon}</div>
        <h3>${ch.label}</h3>
      </div>
      <div class="field" style="margin-top:10px">
        <span>أسماء الأسرار المطلوبة</span>
        ${g.names.map(n => `<code class="secret-name">${n}</code>`).join('')}
      </div>
      <details class="guide" open>
        <summary>من فين تجيب التوكن؟</summary>
        <ol>${g.steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
      </details>
      <div class="limits">${escapeHtml(g.limits)}</div>`;
    grid.appendChild(card);
  });

  const bar = document.createElement('div');
  bar.className = 'card channels-cta';
  bar.innerHTML = `
    <div>
      <h3>ضيف الأسرار مرة واحدة</h3>
      <p>كل الأسرار بتتضاف من صفحة واحدة: Settings → Secrets and variables → Actions → New repository secret.</p>
    </div>
    <a class="btn primary" href="${secretsUrl()}" target="_blank" rel="noopener">افتح صفحة الأسرار</a>`;
  grid.appendChild(bar);
}

function renderAll() {
  renderMode();
  renderStats();
  renderChips();
  renderPosts();
}

/* ------------------------------ الصور ------------------------------ */

function addFiles(list) {
  const files = Array.from(list || []).filter(f => f.type.startsWith('image/'));
  if (!files.length) return;
  if (images.length + files.length > 10) { toast('١٠ صور كتير — قلّل العدد', 'bad'); return; }
  files.forEach(f => {
    const r = new FileReader();
    r.onload = () => { images.push({ name: f.name, mime: f.type, dataUrl: r.result }); renderThumbs(); };
    r.readAsDataURL(f);
  });
}
function renderThumbs() {
  const box = $('#thumbs');
  box.innerHTML = '';
  images.forEach((im, i) => {
    const d = document.createElement('div');
    d.className = 'thumb';
    d.innerHTML = `<img src="${im.dataUrl}" alt=""><button title="شيل">✕</button>`;
    d.querySelector('button').onclick = () => { images.splice(i, 1); renderThumbs(); };
    box.appendChild(d);
  });
}

/* ------------------------------ الإرسال ------------------------------ */

async function submit(now) {
  if (!cfg.pat) { toast('محتاج GitHub Token في تبويب «الإعداد» الأول.', 'bad'); switchView('settings'); return; }
  const dueVal = $('#due-at').value;
  if (!now && !dueVal) { toast('اختار ميعاد النشر أو اضغط «انشر دلوقتي»', 'bad'); return; }
  const text = $('#post-text').value.trim();
  if (!text && !images.length) { toast('اكتب نص أو ارفع صورة', 'bad'); return; }
  if (!selected.size) { toast('اختار قناة واحدة على الأقل', 'bad'); return; }

  const btn = now ? $('#btn-now') : $('#btn-schedule');
  btn.disabled = true;
  const btnText = btn.textContent;
  btn.textContent = 'بيتحفظ…';
  try {
    const id = 'p' + Date.now().toString(36);
    const uploaded = [];
    for (let i = 0; i < images.length; i++) {
      const name = `${id}-${i}.${(images[i].mime.split('/')[1] || 'jpg').replace('jpeg', 'jpg')}`;
      const up = await uploadImage(images[i], name);
      if (up) uploaded.push(up);
    }
    const post = {
      id,
      text,
      title: $('#post-title').value.trim(),
      link: $('#post-link').value.trim(),
      channels: Array.from(selected),
      images: uploaded,
      dueAt: now ? new Date().toISOString() : new Date(dueVal).toISOString(),
      status: 'pending',
      results: {},
      createdAt: new Date().toISOString()
    };
    const next = posts.concat([post]);
    await writePosts(next, (now ? 'نشر فوري: ' : 'جدولة: ') + (text.slice(0, 50) || id));
    if (now) await dispatchRun();

    $('#post-text').value = ''; $('#post-title').value = ''; $('#post-link').value = '';
    images = []; renderThumbs(); updateCharCount();
    renderAll();
    toast(now ? 'اتنشر الطلب — خلال ٥ دقايق تقريبًا' : 'اتجدول ✓ ' + fmtFull(post.dueAt), 'ok');
  } catch (e) {
    toast(e.message, 'bad');
  } finally {
    btn.disabled = false;
    btn.textContent = btnText;
  }
}

function updateCharCount() {
  $('#char-count').textContent = num($('#post-text').value.length) + ' حرف';
}

function switchView(name) {
  $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.view === name));
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  history.replaceState(null, '', '#' + name);
}

/* ------------------------------ البداية ------------------------------ */

function init() {
  loadCfg();
  $$('.tab').forEach(t => t.onclick = () => switchView(t.dataset.view));
  if (location.hash) switchView(location.hash.slice(1));

  const dz = $('#dropzone');
  dz.onclick = () => $('#file-input').click();
  $('#file-input').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', e => addFiles(e.dataTransfer.files));

  $('#post-text').addEventListener('input', updateCharCount);
  updateCharCount();
  $('#btn-schedule').onclick = () => submit(false);
  $('#btn-now').onclick = () => submit(true);

  const d = new Date(Date.now() + 24 * 3600 * 1000);
  d.setHours(10, 0, 0, 0);
  const pad = n => String(n).padStart(2, '0');
  $('#due-at').value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T10:00`;

  $('#btn-save-cfg').onclick = async () => {
    saveCfg();
    const msg = $('#cfg-msg');
    msg.style.display = '';
    msg.className = 'chan-msg';
    msg.textContent = 'بيختبر…';
    const ok = await loadPosts();
    if (ok) {
      msg.className = 'chan-msg ok';
      msg.textContent = cfg.pat ? 'اتوصل ✓ — بيقرا ويكتب في الريبو.' : 'بيقرا بس (قراءة فقط بدون توكن).';
      renderAll();
    } else {
      msg.className = 'chan-msg fail';
      msg.textContent = 'مش قادر أوصل للريبو — اتأكد من اسم الريبو والفرع والتوكن.';
    }
  };
  $('#btn-clear-cfg').onclick = () => {
    localStorage.removeItem('nashr.cfg');
    cfg = { owner: DEFAULTS.owner, repo: DEFAULTS.repo, branch: DEFAULTS.branch, pat: '' };
    loadCfg();
    toast('اتمسح الإعداد من المتصفح');
    loadPosts().then(renderAll);
  };

  setInterval(() => {
    $('#clock').textContent = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).format(new Date());
  }, 1000);

  loadPosts().then(renderAll);
  renderAll();
  setInterval(() => { loadPosts().then(renderAll); }, 60000);
}

init();
