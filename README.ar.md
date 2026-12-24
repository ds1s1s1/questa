<div align="center">
<a name="readme-top"></a>

[English](README.md) &middot; **العربية**

<br/>

<img src="apps/desktop/assets/icon.png" width="88" height="88" alt="أيقونة تطبيق كويستا">

<br/>

# كويستا

<h3 dir="rtl">حوّل مكتبة Steam إلى جدول تختيم حي ومرتّب.</h3>

<p dir="rtl">
مركز قيادة مكتبي لنظام ويندوز بهوية <b>الأوبسيديان الدافئ والذهب الصحراوي</b> مخصّص لعشّاق التختيم. افصل جدول تختيمك المركّز عن كامل مكتبتك، واحسب تواريخ الإنهاء الدقيقة تلقائياً اعتماداً على أوقات <b>HowLongToBeat</b> وميزانية لعبك اليومية، واستعرض بروفايل Steam طبق الأصل مع استوديو تخصيص كامل، وصدّر شهادات تختيم احترافية بدقة <b>2× HiDPI PNG</b>.
</p>

<br/>

[![تحميل Questa-Setup.exe][badge-download]][releases-latest]

<br/>

[![أحدث إصدار][badge-version]][releases-latest] &nbsp;
[![ويندوز 10 و 11][badge-windows]][releases-latest] &nbsp;
[![Electron 45 + React + TS][badge-stack]][electron] &nbsp;
[![حماية 9/9 Fuses][badge-fuses]](#الأمان-والخصوصية) &nbsp;
[![عربي RTL / إنجليزي LTR][badge-bilingual]](README.md)

<br/>

[معرض الواجهات](#معرض-الواجهات) &middot; [أبرز المزايا](#أبرز-المزايا) &middot; [الأمان والخصوصية](#الأمان-والخصوصية) &middot; [التثبيت والتحقق](#التثبيت-والتحقق-عبر-sha-256) &middot; [البنية والتطوير المحلي](#البنية-والتطوير-المحلي) &middot; [الرخصة](#الرخصة)

</div>

<div dir="rtl">

> [!NOTE]
> يعمل تطبيق **كويستا** بشكل **محلي بنسبة 100% فور التثبيت** على ويندوز باستخدام قاعدة بيانات SQLite مدمجة وتشفير مفاتيح Windows DPAPI — بدون أي تتبّع وبدون إجبارك على إنشاء حساب سحابي. ولأن التطبيق مجاني ومفتوح المصدر ولا يحمل شهادة توقيع تجارية مدفوعة، قد يعرض Windows SmartScreen تنبيهاً لمرة واحدة عند التشغيل الأول؛ يمكنك التحقق من سلامة `Questa-Setup.exe` عبر ملف `SHA256SUMS.txt` أو بناؤه من المصدر خلال دقائق.

</div>

---

<div dir="rtl">

## معرض الواجهات

</div>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/hero-schedule.png" alt="لوحة القيادة وجدول التختيم المنظّم" />
      <br/>
      <sub dir="rtl"><b>لوحة القيادة وجدول التختيم المنظّم</b> — الخانة الأساسية والجانبية مع ترتيب السحب والإفلات</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/library-hltb.png" alt="مكتبة الألعاب وأوقات التختيم المتبقية" />
      <br/>
      <sub dir="rtl"><b>مكتبة الألعاب الكاملة وأوقات التختيم</b> — عرض ساعاتك الفعلية والوقت المتبقي من HowLongToBeat</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/steam-profile-mirror.png" alt="مرآة بروفايل Steam واستوديو التخصيص" />
      <br/>
      <sub dir="rtl"><b>مرآة بروفايل Steam طبق الأصل</b> — التصميم الشفاف والخلفية الكاملة مع استوديو التخصيص الشامل</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/certificate-studio.png" alt="استوديو شهادة التختيم" />
      <br/>
      <sub dir="rtl"><b>استوديو شهادة التختيم</b> — 5 قوالب فاخرة و3 مقاسات وتصدير PNG بدقة 2×</sub>
    </td>
  </tr>
</table>

<p align="left"><a href="#readme-top">&#9650; العودة للأعلى</a></p>

---

<div dir="rtl">

## أبرز المزايا

| القسم | الوصف |
| :--- | :--- |
| **فصل جدول التختيم عن المكتبة الكاملة** | احتفظ بجدول تختيم نظيف ومركّز (خانة أساسية + خانة جانبية مع السحب والإفلات) منفصل تماماً عن كامل مكتبة Steam، مع خيار إخفاء الألعاب المخفية والديمو والأدوات. |
| **أوقات HowLongToBeat وتواريخ الإنهاء الذكية** | جلب تلقائي لمدد التختيم (`القصة الرئيسية`، `قصة + جانبيات`، `100%`)، وطرح ساعات لعبك الفعلية لحساب تاريخ الإنهاء المتوقع حسب وقتك اليومي مع تصدير `.ics` للتقويم. |
| **مرآة بروفايل Steam واستوديو التخصيص** | عرض بروفايل Steam بتصميمه الأصلي الشفاف مع الخلفية الكاملة (ثابتة أو فيديو)، المعارض، النشاط الأخير، والأصدقاء، بالإضافة إلى استوديو تخصيص شامل من الألف إلى الياء. |
| **استوديو شهادة التختيم** | 5 قوالب احترافية (*ذهبي فخم، بوستر سينمائي، تحريري بسيط، بلاتينيوم، زجاجي عصري*) و3 مقاسات (`16:9`، `1:1`، `9:16`) بتحكم حي كامل، وتنزيل ونسخ مباشر بدقة **2× HiDPI PNG**. |
| **مركز الاستكشاف والفرز** | تخلّص من حيرة الاختيار عبر **عجلة المزاج**، **البطولة الثنائية**، **الفرز السريع**، **رادار الألعاب المنسية**، وقائمة **ألعاب قريب تخلصها**. |
| **منع الملل وقفل ترتيب السلاسل** | توزيع ذكي (`Anti-Burnout`) يوازن بين الألعاب الطويلة والقصيرة تلقائياً، مع قفل ترتيب الأجزاء في السلاسل لإنهائها بالترتيب الصحيح. |
| **تشغيل مباشر ومذكرة «وين وقفت؟»** | شغّل لعبتك بضغطة زر عبر Steam مع تتبّع تلقائي للجلسات ومذكرة سريعة لتدوين مكان توقفك قبل الإغلاق. |
| **خريطة النشاط وقاعة المشاهير** | استعرض استمراريتك على **خريطة نشاط 52 أسبوعاً**، ووثّق كل لعبة ختمتها في **قاعة المشاهير** مع تقييمك ومذكراتك وبطاقة ملخص السنة. |
| **التكامل وسهولة الاستخدام** | استيراد من **Backloggd**، ربط **Discord RPC**، تحكم بـ **يد اللعب**، اختصارات متوافقة مع الكيبورد العربي (`Ctrl+K`)، وضع التركيز **Zen**، و5 ثيمات مصممة بعناية. |
| **واجهة ويب مرافقة اختيارية** | يعمل محلياً بالكامل، ويمكنك ربط مشروع **Firebase** خاص بك لنشر جدولك على واجهة الويب المرافقة (`apps/web`). وبجانب زر المزامنة خيار يحدد هل البروفايل عام أو خاص. |

<p align="left"><a href="#readme-top">&#9650; العودة للأعلى</a></p>

---

## الأمان والخصوصية

صُمّم تطبيق كويستا بطبقات حماية متقدمة يتم التحقق منها آلياً قبل كل إصدار:

- **تحصين 9/9 من Electron Security Fuses** على ملف `Questa.exe` التنفيذي:

| اسم الحماية (Fuse) | الحالة | الوظيفة الأمنية |
| :--- | :---: | :--- |
| `RunAsNode` | `disabled` | يمنع تحويل التطبيق إلى بيئة Node عشوائية عبر `ELECTRON_RUN_AS_NODE=1` |
| `EnableCookieEncryption` | `enabled` | تشفير مخزن الكوكيز عبر نظام التشغيل |
| `EnableNodeOptionsEnvironmentVariable` | `disabled` | يحظر حقن الشيفرات عبر متغير البيئة `NODE_OPTIONS` |
| `EnableNodeCliInspectArguments` | `disabled` | يمنع ربط مصحح الأخطاء عن بُعد `--inspect` في نسخ الإنتاج |
| `EnableEmbeddedAsarIntegrityValidation` | `enabled` | يتحقق من سلامة وبصمة حزمة `resources/app.asar` المدمجة |
| `OnlyLoadAppFromAsar` | `enabled` | يقصر تحميل شيفرة التطبيق على حزمة `resources/app.asar` فقط |
| `LoadBrowserProcessSpecificV8Snapshot` | `disabled` | يفرض تحميل لقطة V8 القياسية المحصّنة |
| `GrantFileProtocolExtraPrivileges` | `disabled` | يلغي الصلاحيات الإضافية لبروتوكول `file://` |
| `WasmTrapHandlers` | `enabled` | حماية ذاكرة WebAssembly عبر معالجات العتاد |

- **خزنة مفاتيح Windows DPAPI:** يُشفّر مفتاح Steam Web API ومفتاح SteamGridDB الاختياري محلياً عبر `safeStorage` ولا يظهر أبداً في واجهة العرض أو السجلات.
- **عزل كامل وسياسة CSP صارمة:** تفعيل `contextIsolation` و`sandbox` وتعطيل `nodeIntegration`، مع التحقق من جميع قنوات IPC والبروتوكولات المخصصة `questa-app://` و`questa-media://`.
- **نسخ احتياطي مشفّر بدون أي تتبّع:** تصدير واستعادة النسخ الاحتياطية بتشفير **AES-256-GCM** ومفتاح مشتق من كلمة مرورك عبر **scrypt** مع صفر تحليلات أو بيانات تتبّع خارجية.
- **حزمة إصدار نظيفة:** بدون أي ملفات source maps (`.js.map`) داخل `app.asar` وبدون أي مفاتيح مدمجة، مع بصمة `SHA-256` موثّقة.

<p align="left"><a href="#readme-top">&#9650; العودة للأعلى</a></p>

---

## التثبيت والتحقق عبر SHA-256

### 1. التحميل
حمّل ملف **`Questa-Setup.exe`** وملف **`SHA256SUMS.txt`** من [صفحة أحدث إصدار على GitHub][releases-latest].

### 2. التحقق من البصمة عبر PowerShell

</div>

```powershell
Get-FileHash .\Questa-Setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

<div dir="rtl">

تأكد من تطابق قيمة `SHA-256` تماماً مع المحتوى داخل `SHA256SUMS.txt`.

### 3. التثبيت وربط حساب Steam
شغّل **`Questa-Setup.exe`** على ويندوز 10 أو 11 (نواة 64-بت). عند التشغيل الأول يتيح لك معالج الإعداد:
1. مسح مكتبة Steam المثبّتة على جهازك تلقائياً بدون الحاجة لأي مفتاح API، **أو**
2. ربط بروفايل Steam مع مفتاح Steam Web API (يُحفظ مشفّراً عبر Windows DPAPI) لمزامنة كامل مكتبتك، ساعات لعبك، إنجازاتك، ومرآة بروفايل Steam طبق الأصل.

<p align="left"><a href="#readme-top">&#9650; العودة للأعلى</a></p>

---

## البنية والتطوير المحلي

### هيكل المشروع

</div>

```text
questa/
├── packages/shared/     # محرك الجدولة وحساب ساعات HLTB المتبقية وتصدير ICS والأنواع والاختبارات
├── apps/desktop/        # تطبيق سطح المكتب (Electron 45 + React 19 + TS + Tailwind v4 + sql.js)
├── apps/web/            # واجهة الويب المرافقة وعرض البروفايل العام (React + Vite + Tailwind v4)
├── firebase/            # إعدادات استضافة Firebase وقواعد أمان Firestore الاختيارية
└── docs/screenshots/    # لقطات الواجهة الرسمية
```

<div dir="rtl">

### البناء والتشغيل من المصدر

**المتطلبات:** Node.js 22.12+ وnpm 10+ على ويندوز 10 أو 11 (x64). ويحتاج بناء المثبّت إلى Rust أيضًا (`x86_64-pc-windows-msvc`).

</div>

```bash
# تثبيت الحزم
npm install

# تشغيل الاختبارات وفحص الأنواع والبناء الكامل
npm test
npm run typecheck
npm run build

# بناء نسخة سطح المكتب غير المضغوطة، ويحمّل Electron أول مرة (apps/desktop/release/win-unpacked/Questa.exe)
npm run pack:desktop

# بناء مثبّت ويندوز المخصص Tauri v2 SFX (apps/desktop/release/Questa-Setup.exe)
npm --prefix installer install
npm run dist:win

# اختبارات المثبّت بعد بنائه مرة واحدة على الأقل (تستخدم مجلدات مؤقتة فقط)
cargo test --lib --manifest-path installer/src-tauri/Cargo.toml
```

<div dir="rtl">

<p align="left"><a href="#readme-top">&#9650; العودة للأعلى</a></p>

---

## الرخصة

مرخّص بموجب رخصة [MIT](./LICENSE) &copy; 2026 لمساهمي كويستا (`ds1s1s1`).

</div>

<br/>

<div align="center">
<img src="apps/desktop/assets/icon.png" width="44" height="44" alt="شعار كويستا">
<br/><br/>
<sub dir="rtl">صُنع بشغف لعشّاق التختيم. <a href="#readme-top">&#9650; العودة للأعلى</a></sub>
</div>

<!-- reference links -->

[releases-latest]: https://github.com/ds1s1s1/questa/releases/latest
[electron]: https://www.electronjs.org/

<!-- badges -->

[badge-download]: https://img.shields.io/badge/Download_Latest-Questa--Setup.exe-E5A93C?style=for-the-badge&logo=windows&logoColor=0D0E12&labelColor=1A1A1A
[badge-version]: https://img.shields.io/badge/release-v1.0.1-E5A93C?style=for-the-badge&labelColor=1A1A1A
[badge-windows]: https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-E5A93C?style=for-the-badge&logo=windows&logoColor=white&labelColor=1A1A1A
[badge-stack]: https://img.shields.io/badge/Electron%2045-React%20+%20TS-61DAFB?style=for-the-badge&logo=electron&logoColor=white&labelColor=1A1A1A
[badge-fuses]: https://img.shields.io/badge/Electron%20Fuses-9%2F9%20Hardened-22C55E?style=for-the-badge&logo=shield&logoColor=white&labelColor=1A1A1A
[badge-bilingual]: https://img.shields.io/badge/Bilingual-AR%20RTL%20%7C%20EN%20LTR-D9A441?style=for-the-badge&labelColor=1A1A1A
