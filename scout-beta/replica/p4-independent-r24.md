# Independent P4 acceptance — r24

Base: fea8f1eebfce7a1a7389909f903ad0e1c3e227b5 (all three CI workflows success).
Isolated fix branch: fix/scout-p4-independent-dvw / draft PR 7. No production changes or merges.

- Native DVW negative regressions: missing terminal grade, changed name/jersey between sets rejected instead of losing information. Prior r20 verified by full GitHub CI.
- Season tactical totals now include reception-to-first-attack by grade, side-out and break point split by relative rotation and actual single setter zone, including unknown/multiple setter positions. Comparison and CSV use the same rows. Archive overlap is warned for potential copies sharing rally IDs, not claimed to establish identity.
- Phase video row opens the first recorded timestamp per rally, not an inferred starting frame. Missing timestamps are excluded.
- Two-point timebase correction, scale 90–110%, separate from fixed offset, keeps event marks intact. Source/version pinning retained; new model records do not pretend to be legacy single offsets. Verified pure model math, inverse, invalid anchors and old-format compatibility; browser persistence, CSV and playback checks included. A linear model does not resolve cuts, variable speed, camera changes or source identity beyond the existing sampled fingerprint.
- Independent synthetic five-set oracle: 25:23, 23:25, 26:24, 24:26, 16:14; 226 rallies, 904 contacts; every point, rotation, lineup and service checked with independent numerical zone permutation. SO/BP, actual setter zones, first-attack coverage and phase video anchors reconciled with engine totals. No physical input speed claim.
- New calculation tests executed in an isolated JS environment; full latest CI is separately tracked by commit, never claimed before completion.

Outstanding: genuine external DVW to native match and DV4 application interoperability, segmented video/multiple cameras, robust long MP4 across browsers/devices, AI suggestion/recognition, real-match pilot and independent physical-device/server acceptance. No authorization for sole match protocol or release.
