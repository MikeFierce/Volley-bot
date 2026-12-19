# VolleyScout P6.0 — professional release candidate

Base: P5.1 (`44058228ebfdf5dae819eb9c32925fb57fab6da7`).
Scope: Scout only; the stable P5.1 test URL, Telegram bot, main branch and production are not replaced.

## Operator workflows

* Enable LIVE → PRO → «Умные коды». A named receiving player and explicit grade can follow a serve without the reception letter. The same applies to the clearly inferred setter and attacker. Example:
  `a1s+@6:i~st=H~z=1~sub=C b6# b3+~sc=K1 b4#@5~ac=X5~z=2~sub=D`.
  Only unambiguous actions are inferred. Explicit outcomes and winner tokens remain available. Ctrl+Enter validates and commits when safe. The legacy mode is unchanged.
* «Настройка кодов и комбинаций»: define local aliases, terminal grade rules and labels for two-character attack/setter codes. Original codes remain usable; labels and preferences stay on the device.
* LIVE touch entry / rally correction: optional action code, serve type, start zone, end subzone and full-court start/end coordinates. Full-court coordinates are normalized, canonical A-left/B-right and distinct from older half-court coordinates.
* Analytics → PRO professional breakdown: select action, team, set, primary and secondary dimensions. Unknown values stay separate; the report tracks grade and outcome coverage rather than synthesizing missing data. CSV export available.
* Analytics → full court: actual recorded endpoints, trajectories and heat maps; reverse orientation without modifying the data.
* LIVE → video → PRO selection: metadata filters and pre/post-roll, merge overlapping clips inside the same continuous calibrated segment, bounded playback/export with explicit missing-time and limit counts. The existing clip/montage exporter remains in use.
* DVW: write/read explicit professional wire metadata when available. P5 files retain their previous generator and deterministic encoding if P6 fields are absent. Absolute points that can be represented on the DVW grid are rounded and reported; unsupported coordinate types are retained by JSON, not silently invented. External DVW remains analysis-only where native conversion is unsafe. Custom catalog labels are local, not exported as vendor attack tables.

## Verification and release gates

Local Node: 114 passing TAP assertions including 39 P6 tests, plus 26 engine smoke cases and the standalone tactical, history, coding, storage, and other suites. Inline module parity and syntax checked. Actual cloud browser: new P6 UI, shortened four-contact rally → 0:1 → saved revision 2 → X5 in the professional report. Full Chromium/WebKit, crash, performance and PWA upgrade regression scheduled in GitHub Actions. Local Playwright browser binaries were unavailable; the crash test could not start locally (ENOENT), not a demonstrated application failure.

Release gates requiring external equipment: actual Data Volley 4 import and re-export; physical iPhone/iPad Safari, speed benchmark with a trained operator, independent coach acceptance on a full real match, and real isolated cloud/server deployment. No claim of proprietary software parity or production approval before those checks. Use JSON as the lossless backup format.
