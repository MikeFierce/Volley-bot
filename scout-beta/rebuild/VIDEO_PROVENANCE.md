# Local video and timeline confirmation

P3.1 kept timestamps in match events but silently reused them when the operator selected another local recording. This is especially dangerous after an interrupted session or an archive restore, because the media file itself was never retained.

P4 asks for confirmation before replacing an attached file or attaching a file to a match with existing or undoable history. Select **Cancel** for another match, an edited recording, or a recording with a different starting time. Cancel leaves the existing player, playback, playlist, and all marks unchanged. Confirm only for the same timeline; the previous URL is released and bounded playback stops during the switch. No match/archival schema, tally, event, or timestamp is rewritten. Files are still local; neither filenames nor media content are synced or exported.

This is an explicit operator check, not automatic fingerprint matching or offset correction. It intentionally does not infer a match from filename, size, or duration.

Regression (Node with the project's existing Playwright installed):

```sh
node --test scout-beta/rebuild/tests/video-provenance.browser.cjs
```

With a local Chrome binary, set CHROME to its path. To verify the negative control, set SCOUT_REBUILD to the isolated P3.1 rebuild folder: it fails at the initial legacy-timeline check. The fixture contains no real matches or recordings.
