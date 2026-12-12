# P4 independent video continuation — r28

Starting checkpoint: 0541469591ff405dfbf136d0c04f117a5f014496 (r24; all three workflows completed successfully).
Independent draft PR 7, base branch and Production unchanged.

## Implemented
- Up to 30 explicit monotonic source/match intervals for an edited recording. Each interval must span at least 1 s on the match timeline, scale 90–110%, and fit the selected recording. Reject overlap, reverse order, and ambiguous record versions. No interpolation across gaps. Half-open intervals (except final endpoint) provide deterministic boundary semantics; near-cut timestamp rounding never crosses the interval.
- Same mapping for inverse timestamps, seek, playlist playback, trimming checks, CSV and clip/montage export. Clips crossing a cut or without an anchor interval are rejected rather than fabricated. User can adjust clip boundaries. Legacy offset and two-point records remain supported; segmented records are explicit and fail older offset-only validators.
- Up to four local cameras in the current page session. Each File object has a separately confirmed timebase; a new camera starts unbound, so statistic-linked seek, playback, new video timestamps, synchronized CSV and video export do not use an assumed timebase. User can calibrate it or explicitly confirm common timecode. Revisiting a camera restores its in-session alignment after metadata is available. Existing per-recording saved synchronization can be explicitly restored after selecting the file. Cameras are released on match replacement. Video files are not included in backups or uploaded.
- Abort a render if selection, clip bounds/order, title, kind or recording alignment changes.
- Added deterministic tests for interval gaps, endpoints, malformed models and compatibility, plus browser scenarios for cut-safe playback, CSV, storage, camera switching and cancellation.

## Evidence and limits
8/8 alignment tests executed in an isolated JS environment; original r24 CI green. Latest r28 full CI must be confirmed separately. Camera switching is one active recording at a time; no simultaneous synchronized playback, cross-camera montage or automatic cut detection. Fingerprint remains the existing sampled fingerprint, not complete content proof. The interval entry UI uses four numeric columns per line, in seconds; no visual timeline editor yet. Real devices, full external Data Volley 4 exchange, long cross-device MP4 and automatic recognition remain open. No public release or sole-protocol acceptance authorized.
