# Build log — P3.0 experimental
- S02/F02: added opt-in PRO keyboard entry with original grammar, preview, atomic score/draft save, live journal, and persisted preference. Direct parser + engine regression passed. Browser tests on 390/1440 include invalid inputs, stale preview, undo/redo and reload; full CI to verify.
- S03/F03: added actual ledger action search with party/team/player/skill/grade/outcome/rotation/video filters, 50-row paging, exact rally/contact correction link and safe CSV export. Direct dataset/CSV tests passed; browser tests added.
- S04/F04: linked timestamp seek from filtered actions; no AI tagging, playlist or clip export yet.
- Existing engine, server, local revision and touch mode are reused. P2.3 baseline remains unchanged. No deployment.
- No claim of DVW compatibility or superiority to Data Volley. Public-source recon only. Remaining: screenshots/visual diff against available lawful references, report builder, multi-match comparisons, video playlists, interchange fixtures, physical device acceptance, operator benchmark. Feature matrix statuses are implementation statuses, not independent acceptance.

## P3.1
- P3.0 both full CI workflows passed. Added group reports by team, player and rotation with grade breakdown, outcome coverage and explicit denominators; CSV export.
- Two-match team comparison from current match and local archive: Side-Out/Break Point overall and by rotation, skill counts and grades; no identity merging or season-wide aggregation.
- Manual video playlist from filtered recorded actions, bounded by local media duration, no fabricated timestamps or clip file export. Direct reporting regression passed. Browser tests added for 390/1440, local media cue and actual export. Full CI to verify.
- Remaining: professional configurable workspace, report formulas, player/season identity, DVW compatibility using public spec and fixtures, video clip export and AI research; independent acceptance, physical devices, actual server. No production changes.
