# VolleyScout PROFESSIONAL — research map
Baseline P2.3 `510d11fce8577aa9288a40d7f091af9f69d25374`. Separate experimental branch; P2.3 audit remains independent. Public product/help documentation only; no proprietary code, private API, assets or licensed footage copied. Replica methodology: https://github.com/Jakeschincariol/replica-skill (recon, architect, design, build, test, diff). This is an initial public-source inventory, not a verified exhaustive screen walk-through.

## Sources
- DV4 official: https://www.dataproject.com/Products/global/en/volleyball/DataVolley4 — code entry, trajectories, statistical searches, video and clips.
- Click&Scout official: https://www.dataproject.com/Products/GLOBAL/en/Volleyball/ClickAndScout — touch-based court and lineup control.
- VolleyStation: https://blog.volleystation.com/scouting-without-codes-volleystation/ — compatible card and code input.
- VolleyStation: https://blog.volleystation.com/find-change-and-add-match-codes/ — search, edit, filters, keyboard navigation.
- Balltime: https://academy.balltime.com/getting-started/faqs — filtering video actions by athlete, action, outcome.
- Balltime: https://academy.balltime.com/stats/multi-game-stats-analytics — multi-match filters.
- Data Video: https://www.dataproject.com/Products/EN/en/Volleyball/DataVideo — synchronization of statistics and video.

## Screen inventory (our target screens, not competitor screenshots)
| ID | Screen | purpose | states |
| S01 | Setup | roster, starting rotation, roles | empty, valid, duplicate jersey, illegal lineup |
| S02 | LIVE | touch and compact code entry to one ledger | empty rally, draft, terminal, saving, conflict, offline, finished set |
| S03 | Analysis | player/team/rotation reports and event search | no samples, filters, partial tagging, historical corrections |
| S04 | Video | linked actions and clips | absent file/time, selected clip, invalid offset |
| S05 | Library | matches, cloud, exports | local-only, authentication, offline, conflict |

## Flows
F01: roster -> lineup -> start.
F02: select active player -> action -> grade -> append -> winner. New independent code grammar with preview, validation, atomic commit; no assumption of DVW compatibility.
F03: find/edit a historical event -> validate replay -> recalculate statistics.
F04: filter actions -> seek linked video -> review.
F05: save/recover/sync/export match without silently replacing data.

## Boundaries
Competitor closed screens and exact click counts remain unverified. Do not equate public marketing feature descriptions with validated parity. AI automatic video tagging, proprietary file formats, multi-operator collaboration and advanced spreadsheets are future research, not delivered in P3.0 first slice. No competitor screenshots shipped.
