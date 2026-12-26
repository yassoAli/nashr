# ناشر — لوحة نشر واحدة · إعداد ياسر المهندس

لوحة ثابتة على **GitHub Pages**: تكتب البوست مرة، تختار القنوات، وتجدوله.
النشر نفسه بيتم من **GitHub Actions** كل ٥ دقايق — مفيش سيرفر ينام، ومفيش توكنات في الصفحة.

- اللوحة: https://yassoali.github.io/nashr/
- القنوات: تيليجرام · بينترست · لينكد إن · فيسبوك بيج

---

## ١) إعداد اللوحة (مرة واحدة)

اللوحة بتقرا وتكتب ملف `posts.json` في الريبو ده. عشان تكتب محتاج **توكن جيت هاب** خاص بك:

1. افتح: Settings (حسابك) → Developer settings → **Personal access tokens → Fine-grained tokens** → Generate new token.
2. Repository access: **Only select repositories** → `nashr`.
3. Permissions:
   - **Contents: Read and write** (عشان يكتب المنشورات والصور)
   - **Actions: Read and write** (عشان يشغّل النشر فورًا)
4. انسخ التوكن، وافتح اللوحة → تبويب **الإعداد** → الصقه → **حفظ واختبار**.

التوكن بيتخزن في متصفحك انت بس (localStorage) ومش بيتبعت لأي حد غير api.github.com.
عايز تلغي الوصول؟ امسح التوكن من جيت هاب، أو اضغط «مسح الإعداد من المتصفح».

---

## ٢) التوكنات بتاعة المنصات (مرة واحدة لكل قناة)

بتتضاف في: **Settings → Secrets and variables → Actions → New repository secret**
(اللينك موجود جوه اللوحة في تبويب «القنوات»).

| القناة | الأسرار المطلوبة |
| --- | --- |
| تيليجرام | `TELEGRAM_BOT_TOKEN` · `TELEGRAM_CHAT_ID` |
| بينترست | `PINTEREST_TOKEN` · `PINTEREST_BOARD_ID` |
| لينكد إن | `LINKEDIN_TOKEN` · `LINKEDIN_AUTHOR` |
| فيسبوك بيج | `FACEBOOK_PAGE_ID` · `FACEBOOK_PAGE_TOKEN` |

**تيليجرام:** @BotFather → `/newbot` → التوكن. ضيف البوت أدمن في القناة. الـ Chat ID: `@اسم_القناة` أو رقم من @userinfobot (بيبدأ بـ `-100`).

**بينترست:** developers.pinterest.com → Create app → Generate token بصلاحيات `pins:write, boards:read, boards:write`. الـ Board ID من آخر لينك البورد. **لازم صورة مع كل بين.**

**لينكد إن:** linkedin.com/developers → Create app → منتج "Share on LinkedIn" + "Sign in with LinkedIn using OpenID Connect" → Auth → OAuth 2.0 tools → Create token بصلاحيات `openid, profile, w_member_social` (+ `w_organization_social` للصفحة).
`LINKEDIN_AUTHOR` = `urn:li:person:<رقمك>` أو `urn:li:organization:<رقم الصفحة>`. التوكن بيعيش **٦٠ يوم**.

**فيسبوك بيج:** Graph API Explorer → Get Page Access Token بصلاحيات `pages_manage_posts, pages_read_engagement` → **مدّده** من Access Token Debugger → `FACEBOOK_PAGE_TOKEN`. الـ Page ID من About.

> أي قناة من غير أسرار بتظهر في القائمة كـ «فشل» ومعاها سبب واضح بالعربي — مش بتوقف باقي القنوات.

---

## ٣) إزاي الجدولة بتشتغل

- كل ٥ دقايق بيقوم `publish` workflow: بيقرا `posts.json`، بينشر أي بوست ميعاده جه، وبيكتب النتيجة (تم / فشل + السبب) في نفس الملف.
- جيت هاب ممكن يتأخر دقايق في التشغيل — مقبول لبوسطات السوشيال.
- «انشر دلوقتي» بتشغّل الـ workflow فورًا (لو التوكن معاه صلاحية Actions)، وإلا بيتنفذ في أول دورة.
- **الجدولة بتقف لو الريبو مافيهوش أي نشاط ٦٠ يوم** (سياسة جيت هاب) — أي تعديل أو نشر بيرجّعها.
- الصور بتترفع في مجلد `media/` والريبو عام، فالصور والمسودات ظاهرة في الريبو.

---

## ٤) الأمان

- توكنات المنصات في **GitHub Secrets** (مشفّرة عند جيت هاب) ومش بتظهر في اللوحة ولا في الملفات.
- اللوحة نفسها صفحة ثابتة: مفيش سيرفر، مفيش قاعدة بيانات، مفيش مكان تخزن فيه توكن غير متصفحك.
- مفيش أي حذف أو تعديل لأي بوست منشور من اللوحة — النشر بس.
- توكن اللوحة (PAT) مقتصر على الريبو ده وبصلاحيتين بس.

---

## ٥) حدود النسخة دي

| الحاجة | الوضع |
| --- | --- |
| تيليجرام | نص + صورة + لحد ١٠ صور |
| بينترست | صورة واحدة لكل بين (أول صورة) |
| لينكد إن | نص + صورة واحدة |
| فيسبوك بيج | نص + صور متعددة |
| إنستجرام / تيك توك / يوتيوب | مش في النسخة دي (محتاجين مراجعة تطبيق) |

---

## ٦) لو حصلت مشكلة

- **«محتاج GitHub Token»** → تبويب الإعداد، الصق التوكن.
- **«جيت هاب رفض الحفظ: Bad credentials»** → التوكن غلط أو منتهي أو مش عليه Contents: write.
- **بوست «منتظر» ومش بيتنشر** → افتح تبويب Actions وشوف آخر تشغيل؛ لو الأكشن متوقف (٦٠ يوم) اضغط «Run workflow».
- **«تيليجرام مش متظبط»** → ضيف الأسرار وارجع شغّل «انشر دلوقتي».
