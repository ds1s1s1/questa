<div align="center">
<a name="readme-top"></a>

<img src="apps/desktop/assets/icon.png" width="88" height="88" alt="Questa App Icon">

<br/>

# Questa — كويستا

### Turn your Steam library into a living completion schedule — حوّل مكتبة Steam إلى جدول تختيم حي ومرتّب

A luxury **Warm Obsidian & Desert Gold** Windows desktop command center for Steam completionists. Curate a focused completion queue separate from your full library, compute real completion dates from **HowLongToBeat** (`Main` / `Main+` / `100%`) and your daily play budget, mirror & customize your **Steam Profile 1:1**, and export **2× HiDPI Completion Certificates** in Arabic RTL or English LTR.

<br/>

[![Download Questa-Setup.exe][badge-download]][releases-latest]

<br/>

[![Latest Release][badge-version]][releases-latest] &nbsp;
[![Windows 10/11 x64][badge-windows]][releases-latest] &nbsp;
[![Electron 45 + React + TS][badge-stack]][electron] &nbsp;
[![9/9 Electron Fuses][badge-fuses]](#security--privacy) &nbsp;
[![Bilingual AR RTL / EN LTR][badge-bilingual]](#core-highlights)

<br/>

[Screenshots](#visual-showcase) &middot; [Core Highlights](#core-highlights) &middot; [Security & Privacy](#security--privacy) &middot; [Install & Verify](#installation--sha-256-verification) &middot; [Tech Stack](#tech-stack--local-development) &middot; [License](#license)

</div>

> [!NOTE]
> **Questa (`كويستا`)** works **100% locally out of the box** on Windows using an embedded SQLite database (`sql.js`) and Windows DPAPI secret encryption — zero telemetry, zero mandatory cloud accounts. Because it is a free open-source desktop app distributed without a commercial Authenticode certificate, Windows SmartScreen may show a one-time prompt on first run; verify `Questa-Setup.exe` against `SHA256SUMS.txt` or build from source in minutes.

---

## Visual Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/hero-schedule.png" alt="Now Playing Hero & Curated Completion Schedule" />
      <br/>
      <sub><b>Now Playing Hero &amp; Curated Schedule</b> — لوحة القيادة وجدول التختيم المنظّم</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/library-hltb.png" alt="All Games Library with HLTB Time-to-Beat & Remaining Hours" />
      <br/>
      <sub><b>Full Library &amp; HLTB Remaining Hours</b> — مكتبة الألعاب وأوقات التختيم المتبقية</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/steam-profile-mirror.png" alt="1:1 Transparent Steam Profile Mirror & A-to-Z Customizer" />
      <br/>
      <sub><b>1:1 Transparent Steam Profile Mirror</b> — مرآة بروفايل Steam واستوديو التخصيص</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/certificate-studio.png" alt="Completion Certificate Studio (5 Templates, 2x HiDPI PNG)" />
      <br/>
      <sub><b>Completion Certificate Studio</b> — استوديو شهادة التختيم (5 قوالب ودقة 2×)</sub>
    </td>
  </tr>
</table>

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

---

## Core Highlights

| Area | English | العربية |
| :--- | :--- | :--- |
| **Curated Schedule vs. Full Library** | Keep a clean, drag-and-drop **Completion Schedule** (Main + Side slot) completely separate from your full Steam **Library**, with hidden-game & demo/tool filtering. | فصل كامل بين **جدول التختيم المركّز** (خانة أساسية + جانبية بالسحب والإفلات) وبين **المكتبة الكاملة** مع استبعاد الألعاب المخفية والديمو والأدوات. |
| **HLTB Time-to-Beat & Dynamic ETAs** | Automatically fetches **HowLongToBeat** (`Main`, `Main+`, `100%`), subtracts your real Steam playtime, and calculates exact finish dates from your weekday/weekend budget (with `.ics` calendar export). | جلب تلقائي لأوقات **HowLongToBeat** (`القصة` / `إضافات` / `100%`) وطرح ساعات لعبك الفعلية لحساب تواريخ إنهاء دقيقة حسب ميزانيتك اليومية مع تصدير `.ics`. |
| **1:1 Steam Profile Mirror & Studio** | Renders your authentic Steam profile layout (transparent glass, full-bleed static/video background, artworks, reviews, recent activity, friends) plus an **A-to-Z Profile Customizer**. | عرض **بروفايل Steam طبق الأصل** (الشفافية، الخلفية الكاملة، المعارض، النشاط الأخير) مع **استوديو تخصيص شامل من الألف إلى الياء**. |
| **Completion Certificate Studio** | 5 collector-grade templates (*Obsidian Gold, Cinematic Full-Bleed, Minimalist Editorial, Platinum Trophy, Retro/Arcade Glass*), 3 aspect ratios (`16:9`, `1:1`, `9:16`), live controls, and crisp **2× HiDPI PNG** download & clipboard copy. | **5 قوالب احترافية** و**3 مقاسات** (`16:9`، `1:1`، `9:16`) بتحكم حي كامل وتصدير ونسخ مباشر بصيغة **PNG بدقة 2×** بالعربية والإنجليزية. |
| **Discovery Hub** | Break choice paralysis with the **Mood Wheel**, **Head-to-Head Tournament**, **Swipe Triage**, **Dust Collector** radar, and **Quick Wins** (games close to finishing). | تخلّص من حيرة الاختيار عبر **عجلة المزاج**، **البطولة الثنائية**، **الفرز السريع**، **رادار الألعاب المنسية**، وقائمة **قريب تخلصها**. |
| **Anti-Burnout & Franchise Chain Lock** | Automatically alternates long RPGs with short palette-cleanser games and locks multi-part series in strict chronological order. | توزيع ذكي لمنع الملل بين الألعاب الطويلة والقصيرة، مع **قفل ترتيب السلاسل** لإنهاء الأجزاء بالترتيب الصحيح. |
| **1-Click Steam Launch & Session Notes** | Launch straight via `steam://run/<appId>`, track play sessions automatically, and jot down **"Where Did I Leave Off?"** notes before closing. | تشغيل مباشر للألعاب بضغطة زر مع **تتبع تلقائي للجلسات** ومذكرة سريعة **"وين وقفت؟"** لتكملة سلسة في الجلسة القادمة. |
| **52-Week Heatmap & Hall of Fame** | Visualize your yearly consistency on a **52-Week Activity Heatmap**, celebrate finished games in the **Hall of Fame**, and generate Year-in-Review cards. | **خريطة نشاط 52 أسبوعاً**، و**قاعة مشاهير** فخمة لتوثيق تختيماتك وتقييماتك ومذكراتك. |
| **Integrations & Ergonomics** | **Backloggd** import, **Discord Rich Presence**, **Gamepad** navigation, **Arabic-safe keyboard shortcuts** (`Ctrl+K` Command Palette), Zen Focus Mode, and 5 curated themes. | استيراد من **Backloggd**، ربط **Discord RPC**، تحكم بـ **يد اللعب**، اختصارات متوافقة مع الكيبورد العربي، وضع التركيز **Zen**، و5 ثيمات فخمة. |
| **Optional 2-Way Cloud Sync & Web Companion** | Stay 100% local or optionally connect **Firebase** for two-way sync and a lightweight **Web Companion** (`apps/web`) with public shareable profiles. | يعمل **محلياً 100%** مع خيار الربط السحابي ثنائي الاتجاه عبر **Firebase** وواجهة ويب مرافقة لمشاركة بروفايلك. |

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

---

## Security & Privacy

Questa is built with defense-in-depth desktop hardening verified before every release:

- **9/9 Electron Security Fuses:** Verified statically on every packaged `Questa.exe`:

| Electron v1 Fuse | State | Protection |
| :--- | :---: | :--- |
| `RunAsNode` | `disabled` | Prevents `ELECTRON_RUN_AS_NODE=1` arbitrary Node execution |
| `EnableCookieEncryption` | `enabled` | OS-level encryption for Chromium cookie storage |
| `EnableNodeOptionsEnvironmentVariable` | `disabled` | Blocks `NODE_OPTIONS` / `NODE_EXTRA_CA_CERTS` injection |
| `EnableNodeCliInspectArguments` | `disabled` | Blocks `--inspect` / V8 remote debugger attachment |
| `EnableEmbeddedAsarIntegrityValidation` | `enabled` | Validates embedded `resources/app.asar` header integrity |
| `OnlyLoadAppFromAsar` | `enabled` | Restricts app loading exclusively to `resources/app.asar` |
| `LoadBrowserProcessSpecificV8Snapshot` | `disabled` | Enforces standard hardened V8 snapshot loading |
| `GrantFileProtocolExtraPrivileges` | `disabled` | Removes elevated `file://` privileges |
| `WasmTrapHandlers` | `enabled` | Hardware trap-based WebAssembly bounds protection |

- **Windows DPAPI Secret Vault:** Your Steam Web API Key and optional SteamGridDB key are encrypted at rest via Electron `safeStorage` (Windows DPAPI) and never exposed to renderer code or logs.
- **Strict Sandbox & CSP:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, validated IPC bridges, custom `questa-app://` and `questa-media://` protocols with path-traversal guards, and strict allowlisted external URL opening.
- **Encrypted Local Backups & Zero Telemetry:** Export/import full backups encrypted with **AES-256-GCM + PBKDF2** (`210,000` iterations). Zero analytics, zero tracking pixels, zero third-party telemetry.
- **Clean Shipped Artifacts:** Zero source maps (`.js.map`) in `app.asar`, zero bundled credentials, and SHA-256 verification via `SHA256SUMS.txt`.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

---

## Installation & SHA-256 Verification

### 1. Download
Download **`Questa-Setup.exe`** and **`SHA256SUMS.txt`** from the [Latest GitHub Release][releases-latest].

### 2. Verify SHA-256 Checksum (PowerShell)
```powershell
Get-FileHash .\Questa-Setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```
Confirm the SHA-256 hash matches `SHA256SUMS.txt` byte-for-byte.

### 3. Install & Connect Steam
Run `Questa-Setup.exe` (Windows 10 / 11 x64). On first launch, the onboarding wizard lets you:
1. Scan your local Steam installation automatically (no API key needed to start), **and/or**
2. Link your Steam profile + Steam Web API Key (stored encrypted via Windows DPAPI) to sync your full library, playtime, achievements, and 1:1 Steam Profile Mirror.

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

---

## Tech Stack & Local Development

### Monorepo Structure

```text
questa/
├── packages/shared/     # Scheduling engine, HLTB remaining-hours math, ICS export, shared types & tests
├── apps/desktop/        # Electron 45 + React 19 + TypeScript + Tailwind v4 + Motion + dnd-kit + sql.js
├── apps/web/            # Companion web viewer & public profile showcase (React + Vite + Tailwind v4)
├── firebase/            # Optional Firebase Hosting & hardened Firestore Security Rules
└── docs/screenshots/    # Clean showcase screenshots
```

### Build & Run Locally

**Requirements:** Node.js 22+ and npm 10+ on Windows 10/11 x64.

```bash
# Install workspace dependencies
npm install

# Run shared build, unit & security tests, typechecks, and full production builds
npm run build:shared
npm test
npm run typecheck
npm run build

# Package unpacked desktop build (apps/desktop/release/win-unpacked/Questa.exe)
npm run pack:desktop

# Build Windows NSIS installer (apps/desktop/release/Questa-Setup.exe)
npm run dist:win
```

<p align="right"><a href="#readme-top">&#9650; back to top</a></p>

---

## License

[MIT](./LICENSE) &copy; 2026 Questa Contributors (`ds1s1s1`).

<br/>

<div align="center">
<img src="apps/desktop/assets/icon.png" width="44" height="44" alt="Questa Emblem">
<br/><br/>
<sub>Built with care for Steam completionists — صُنع بشغف لعشّاق التختيم. <a href="#readme-top">&#9650; back to top</a></sub>
</div>

<!-- reference links -->

[releases-latest]: https://github.com/ds1s1s1/questa/releases/latest
[electron]: https://www.electronjs.org/

<!-- badges -->

[badge-download]: https://img.shields.io/badge/Download_Latest-Questa--Setup.exe-E5A93C?style=for-the-badge&logo=windows&logoColor=0D0E12&labelColor=1A1A1A
[badge-version]: https://img.shields.io/badge/release-v1.0.0-E5A93C?style=for-the-badge&labelColor=1A1A1A
[badge-windows]: https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-E5A93C?style=for-the-badge&logo=windows&logoColor=white&labelColor=1A1A1A
[badge-stack]: https://img.shields.io/badge/Electron%2045-React%20+%20TS-61DAFB?style=for-the-badge&logo=electron&logoColor=white&labelColor=1A1A1A
[badge-fuses]: https://img.shields.io/badge/Electron%20Fuses-9%2F9%20Hardened-22C55E?style=for-the-badge&logo=shield&logoColor=white&labelColor=1A1A1A
[badge-bilingual]: https://img.shields.io/badge/Bilingual-AR%20RTL%20%7C%20EN%20LTR-D9A441?style=for-the-badge&labelColor=1A1A1A
