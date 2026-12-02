# Exact video cut (2026-12-02)

Status: design, approved in conversation piece by piece; builder check done
(2026-12-02); waiting for Jasper's read of this document.

## Why

Trim is lossless: ffmpeg copies the recording's packets (`-c copy`), and a
copied piece can only start on a keyframe (every 0.5 s in recordings since
2026-12-01, up to 1.7 s apart in older ones). So every kept piece starts up
to one keyframe gap before its handle. The editor plays cuts exactly; the
file doesn't. Measured on a real 49 s clip with Auto cut at 0.1 s padding
(2026-12-01): 4.25 s planned, about 1.9 s actually removed, two short cuts
gone entirely. Jasper wants the trimmed file to match what the editor shows.

## Goal

Every kept piece of a trim, the first one included (the trim start), starts
where its handle is, to the frame. The rest of the file stays a lossless
copy.

## Non-goals

- Re-encoding audio: Opus packets (60 ms in Lumia's recordings, not 20 ms as
  first assumed) are copied, each head's audio kept at its own time.
- Piece ends: a copied piece already ends at its frame (`-t`).
- Changing the keyframe interval, switching to MP4, adding encoders to the
  bundled ffmpeg (all weighed and dropped).

## Anti-goals

- No new binary, no licence change: the bundled ffmpeg stays the minimal
  LGPL build (no decoders, no encoders, no external libraries).
- Never a broken file or a lost edit: any failure falls back to today's
  keyframe cut.
- The window never freezes while it works.

## Approaches (decided)

- **Re-encode around the cut, in the editor's window with WebCodecs, own
  small WebM reader and writer** (picked, Jasper 2026-12-02).
- Add libvpx to the bundled ffmpeg: less code, but an external library in a
  build kept library-free on purpose; dropped.
- The Mediabunny library for WebM reading / writing: MPL-2.0 to track and a
  bundle dependency for a narrow job; dropped.
- Decoding frames by seeking a `<video>`: the recordings have uneven frame
  timing, so not every frame at its exact time; dropped.
- MP4 with an edit list: depends on every player honouring it; dropped.

## How it works

Terms, per kept piece: **S** its start (the trim start or a cut's end), **E**
its end, **P** the keyframe at or before S, **K** the first keyframe after S.

- **Head**: S to K, re-encoded (video only). **Tail**: K to E, copied as
  today. S on a keyframe: no head. No keyframe before E: the whole piece is
  head, no tail.
- **Proven** (throwaway test, 2026-12-01, `recording-2026-12-01-10-01-37`,
  joined with the 3.1.0 app's own ffmpeg): re-encoded VP9 heads and copied
  tails join with the `concat` demuxer, decode without errors, timestamps
  only go forward, each part within 0 to 50 ms of its plan. The joined
  file was 0.13 s long over 6 parts because concat uses each part's rounded
  length; giving each part its planned `duration` in the ffconcat list is
  expected to remove that (check it).

Steps when Trim is pressed (with cuts or without):

1. **Find the keyframes and the raw data (main).** For each piece start S,
   the bundled ffmpeg copies the video from P onward (input seek to S lands
   on P) into a hidden temp file beside the target, keeping the source's
   timestamps, long enough to reach K (a few seconds, or to E).
2. **Make the head (main window's renderer, WebCodecs).** A small WebM
   reader (`shared/`, unit-tested) gives the video track (VP9, width,
   height) and its blocks (time, keyframe flag, data). `VideoDecoder`
   decodes from P; frames from S to before K go to `VideoEncoder` (VP9, same
   size, the first frame a keyframe), keeping their source times shifted to
   start at 0. A small WebM writer (`shared/`, unit-tested, round-trips with
   the reader) saves the head as a video-only WebM. Sent to main.
3. **Build the parts (main, bundled ffmpeg).** Head: the head video plus the
   audio copied exactly from S to K (seek to P, cut on the output side, as
   in the test). Tail: K to E copied (input seek to K, a keyframe, so
   exact).
4. **Join (main).** ffconcat list head, tail, head, tail, … with each part's
   planned duration; `concat` + `-c copy`, then into place as today. The
   row's `trim.actualStartMs` equals `startMs` and `trim.exact` is true.

## Behaviour

- **Fallback** (Jasper, 2026-12-02): anything failing in steps 1 to 4
  (the encoder refusing the size, a decode error, a missing keyframe in
  reach, a reader / writer error) makes the trim run today's keyframe cut
  instead, and a warning toast says "Cut to the nearest keyframe". The
  trim itself still succeeds.
- **Old recordings**: the same; their heads are longer (up to about 1.7 s).
- **Progress**: the Trim button's spinner as today. Many cuts take a while
  (a 9-minute clip with 64 cuts is tens of seconds of 4K encoding), so while
  heads are made a toast counts them, e.g. "Trimming (12 of 64)", gone when
  the trim ends. (Builder's call on wording within STYLEGUIDE › Voice; no
  " · ".)
- **Leaving the editor stops it** (Jasper, 2026-12-02): going back to the
  Dashboard, or closing the window (which goes to the Dashboard and hides),
  while heads are being made cancels the trim: encoders closed, temp files
  removed, nothing saved, the row as it was. Like leaving with an edit that
  was never trimmed. Once main has started the final join (steps 3 to 4,
  short) it finishes as a trim does today. While it runs the editor shows
  the spinner and the count and the trim bar is locked, so the edit can't
  change under it. The clipboard copy at the end stays as today (the editor
  is still open when it happens).
- **Exactness check** (builder's proposal, settled by Claude): after the
  join, main checks the video timestamps only go forward and the file's
  length is within about one frame per join of the plan; failing that, the
  keyframe cut runs instead, with the fallback toast. Each join aims for one
  frame or better.
- **Redoing old trims** (settled by Claude): the row's trim records whether
  it was exact (`trim.exact: true`). An applied trim without it (made before
  this, or a fallback) keeps Trim enabled, so pressing it redoes the same
  edit exactly without moving a handle.
- **Temp files**: hidden, beside the target in the save folder like today's
  part files, always removed at the end.

## Left to the builder

- Encoder settings: the VP9 codec string (level fitting 4K), bitrate (high
  enough that the head isn't visibly softer than the copied video; the
  source's own data rate is a fair base), realtime vs quality mode.
- Lookahead length in step 1, and the IPC shape (one call per head, or
  chunks like the recorder's save).
- Module layout and names; what the toast's count counts.
- Whether step 3's head audio and the head video are muxed in one ffmpeg
  run or two.
