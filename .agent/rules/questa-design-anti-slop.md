# Questa Design & Anti-AI-Slop Rules

1. **Editorial Game-Launcher Aesthetic:** Deep layered obsidian surfaces (`#090A0E` / `#11131A` / `#181B24`) with specular `1px` hairline borders (`rgba(255,255,255,0.07)`), subtle ambient artwork bleed behind hero headers, and disciplined typography (`IBM Plex Sans Arabic`, `Plus Jakarta Sans`, `Space Grotesk`, `tabular-nums` for hours/dates/levels).
2. **Zero AI Slop:** No washed-out blue/purple SaaS cards, no neon glow boxes, no repetitive stat-pill walls, no emoji in UI headings/buttons, no dev feature numbers (`#1`, `#10`, `#17`), and no placeholder cards.
3. **Zero Raw `<select>` Elements:** Every dropdown in `apps/desktop/src` MUST use `QuestaSelect.tsx` (accessible RTL-aware portal with keyboard navigation and viewport flip).
4. **5 Curated Themes:** Support `obsidian-gold`, `steam-midnight`, `nordic-slate`, `crimson-forge`, and `paper-light` via CSS variables (`[data-theme="..."]`) and live Electron `titleBarOverlay` updates.
5. **Motion & RTL/LTR Parity:** Animate `transform` and `opacity` only, respect `prefers-reduced-motion`, keep URLs/keys/IDs `dir="ltr"`, and ensure clean RTL/LTR mirroring across `1280x720`, `1920x1080`, and `2560x1440`.
