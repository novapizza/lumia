# Video editor design pass

Status: built and locked in (2026-11-23). Keyframes and the exact cut, once a todo, are done (2026-12-01 / 02, below). The sections below record the
design as approved on 2026-11-22; **As built** (next) says where it ended up after the day's tries, and wins where they
differ. The image editor: `IMAGE-EDITOR.md`.

## As built (2026-11-23)

- **App bar:** the gear becomes the Back arrow to the Dashboard (the editor is a pop-over over the Dashboard; an X,
  a Back after the logo and a round X over the video were tried). The slot holds Copy · Save · Delete · Upload as icon buttons (Delete since 2026-11-27);
  Upload follows the Dashboard's rule with the Upload menu (R2 / Google Drive per destination).
- **Video:** starts muted; click plays / pauses; no native controls.
- **Trim bar floats over the video** (`absolute left-(--mx) right-(--mx) bottom-(--my)`: 10px from the sides, 20px from the bottom, the image toolbar's
  `EDGE_X` / `EDGE_Y`; `rounded-lg`, `bg-toolbar`, inset `line`
  edge, `p-2.5`) and **fades out** (300ms) after 3s without pointer moves or when playback starts; back on a move or
  pause; never while the pointer or keyboard focus is on it.
- **Layout:** play/pause and mute stacked on the left; Trim (accent, `cut`) and Reset (`restart_alt`, RotateCcw,
  as in Settings) stacked on the right; the filmstrip between (60px tall, rounded 6px, square on a side whose handle
  is within 12px of the end; an outset `ring-line-subtle` edge; no frame dividers). No row under it: the keyframe note
  and the shortcut hints went (the keys are in Settings › Hotkeys › Video editor, changeable since 2026-11-24:
  Play or pause Space, Set trim start D, Set trim end F, Step back / forward a frame ← / →, Step back / forward ten
  frames ⇧← / ⇧→; the steps were two rows, one per distance, until then; definitions in `src/lib/editor-keys.ts`).
- **Filmstrip marks:** outside the trim washed 70% black in dark / 70% white in light; a thin red (`danger`) 2px
  playhead under the purple frame; the purple frame and handles plain (shadows tried and dropped); the landing bracket
  on hover outside the selection.
- **Time bubbles** (tooltip style with a 6px triangle, QuickTime-like): the start time over a dragged start handle,
  the end time over the end handle, the landing time over the bracket, the playhead time while playing or scrubbing;
  the selection's length in the middle while a handle is dragged. 7px from their handle (they overlap the bar by 3px).
- **Dragging a handle shows its frame in the video;** the video returns to the playhead on release (and plays again
  if it was playing).

## Filmstrip and playhead (2026-11-27)

- **The strip is there when the bar is.** Each recording has a saved strip (`thumbnails/<id>-strip.webp`): 20 tiles
  of 214×120 in one row, WebP at quality 0.2 (Jasper compared 0.6 / 0.4 / 0.2 by eye; at this size 0.2 is fine),
  about 15 KB a recording. The bar paints it in one go before its first frame; no tile-by-tile sweep. It used to
  decode up to 40 frames one after another on every open (about 0.3 s at 4K, left to right).
- **Who makes it:** the recorder, while recording, so a new recording's strip exists before the editor opens. Older
  recordings get one in the background, whatever is on screen first (Jasper: on the Dashboard the card previews of
  the clips in view, in the editor the open clip's strip). A clip opened before its turn gets it on the spot: an
  empty track, then the whole strip at once.
- **Tiles look alike:** each tile is brought down in steps of at most 2x. One big draw gave some tiles crisp bright
  text and others grey, by how Chromium held the frame; the averaged look is the one that can be had every time.
- **Always the original recording:** a trim doesn't change the strip.
- **Dragging the playhead** follows the pointer: the video's own time no longer overwrites it while a seek is on its
  way (it pulled the playhead back behind the pointer, up to 47px).
- **Frame step:** one frame of the rate that recording was made at (`HistoryItem.fps`; 30 now, about 60 before
  2026-11-18).


## Audio waveform (2026-11-30)

What for (Jasper): see where talking starts, spot silent stretches (for trimming by audio, later), check that the mic recorded. New recordings only, no decoding of older files.

- **When**: while the editor is unmuted; mute hides it at once. Older recordings and recordings with the Mic never on show frames only.
- **Look** (locked in mockups, `.superpowers/brainstorm/19761-1796040809/content/waveform-shared-border-v3.html`): bars 2px wide, 1px apart, white at 92%, standing on the strip's bottom edge, up to 24px tall (of the 60px strip); a 1px edge in black at 55% on each bar's top and sides, the 1px gap between two bars their shared border (as tall as the taller one), all edges one path filled once so nothing stacks; no band behind it. Silence is the minimum 1px bar. Tried and dropped: a dark band behind the bars (with and without an outline), the bars in their own lane under the strip, a mirrored waveform over dimmed frames, video-pink bars, a connected outlined shape, wider bars, silence drawn as nothing.
- **Layering**: over the frames, under the outside-trim dims (so it fades with the frames), the purple frame and the playhead.
- **Scale**: each bar the loudest 50 ms slot it covers; -50 dB or quieter is the minimum bar, 0 dB full height. Loud speech can clip with Chromium's automatic gain control, which stays on (Jasper: it keeps normal speech from being too quiet; off, normal speech was ~15 dB quieter); clipping shows at full height.
- **Data**: the recorder measures the mic's peak every 50 ms of recorded time (`AnalyserNode`, `RecordedClock`: a pause adds nothing, the Mic off measures as silence) and saves one byte per slot with the recording (`levelsFile`), plus `hasAudio` (the Mic on at some point). `shared/audio-levels.ts` holds the maths (unit-tested).
- **Used by**: Auto cut (below). The recording toolbar's live mic bars measure separately (pitch bands, `design/LIVE-MIC-BARS.md`).
- **Known small gaps** (review, 2026-11-30): the waveform spreads over the clip rather than being placed by time (up to ~5% drift on 1-2 s clips); the analyser window (~85 ms) is wider than a slot; the Mic turned on and off only during a pause counts as audio.

## Intent

The video editor (`/editor` with a recording) should look and behave like
the Dashboard and Settings: the same app bar, layers, buttons, type scale,
hover and copy rules (`design/STYLEGUIDE.md`). Two behaviour fixes ride
along: scrubbing that keeps showing frames, and a tighter trim cut.

## Decisions (Jasper, 2026-11-22)

- **App bar:** the editor shows the shared AppBar (logo, theme, Settings)
  and puts its own controls in the slot, like the Dashboard's filters. The
  editor's own top bar goes, and so does the bare 40px strip on Windows (two
  bars stacked today).
- **Own player controls:** no native `<video controls>`; play / pause and
  mute live in the trim bar, a click on the video plays or pauses.
- **Keyframes every 0.25s** (`KEYFRAME_INTERVAL_MS` 1000 → 250 in
  `RecorderHost.tsx`), so a trim snaps back at most 0.25s; kept only after a
  file-size measurement (below). An exact cut (WebCodecs re-encode of the
  start) is a later project; the bundled ffmpeg has no encoders (LGPL-only,
  no external libraries).
- **Scrubbing fix:** seeks are chained (the next starts when the previous
  frame has landed, always to the newest position), so dragging shows
  frames all the way.

## Proposals Jasper didn't object to (CC's, 2026-11-22)

- **Slot, left to right:** Back (framed icon button, `arrow_back`, tooltip
  "Back") · Copy · Save · Upload (framed text buttons, Settings' `BUTTON`).
  Lumia and Google Drive become one **Upload** button, as on the list rows:
  the share workflow (R2) when set up, else Google Drive when connected,
  left out when neither is.
- **New** (new capture) leaves the editor: captures start from the
  Dashboard, the hotkeys and the tray.
- **History** (recent images panel) is hidden for videos; it returns in the
  image editor review.
- **Toasts:** the shared app toast since 2026-11-24 (STYLEGUIDE › Toasts:
  fill by kind, centred under the app bar); copy per STYLEGUIDE › Voice ›
  Toast text ("Uploaded, link copied", "Trimmed, original kept",
  "Trimmed, couldn't copy video" as a warning).

## Layout

```
[● ● ●] (logo) Lumia      [← ] [Copy] [Save] [Upload]          [☾] [⚙]
┌──────────────────────────────────────────────────────────────────────┐
│                    video, centred, on bg-content                     │
├──────────────────────────────────────────────────────────────────────┤ .edge-t
│ ▓▓▓▓[▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓|▓▓▓▓▓▓▓▓▓▓▓▓▓▓]▓▓▓▓      filmstrip, 70px  │ bg-toolbar
│ [▶][🔊] 0:03.20 / 0:17.53   [D] Start [F] End …   17.53s [↺ Reset] [Apply trim] │
└──────────────────────────────────────────────────────────────────────┘
```

- **Video area:** `bg-content` (the Dashboard's clip area), no dot pattern;
  the video centred at no more than its encoded size (as today). Click =
  play / pause; arrow cursor.
- **Trim bar:** `bg-toolbar`, `.edge-t` (inside top edge), no glass.
  - Filmstrip as today: accent handles, white playhead, dark wash outside
    the selection (raw white / black allowed: drawn over media).
  - Bottom row, `h-12 px-4`, three columns:
    - Left: play / pause (`play_arrow` / `pause`, tooltip "Play" / "Pause")
      and mute (`volume_up` / `volume_off`, "Mute" / "Unmute"; only when the
      recording has an audio track) as 32px framed icon buttons, `gap-2`;
      then the time `0:03.20 / 0:17.53` (Control rank: 12px medium
      `tabular-nums` `fg-secondary`; current `fg`).
    - Centre: shortcut hints, keycaps 10px medium on `bg-elevated` with a
      `line` edge, labels 10px `fg-tertiary`.
    - Right: selection length (`17.53s`, 12px medium `fg-tertiary`), Reset
      (framed text button with `undo`), Apply trim (accent fill like
      Settings' Connect: `bg-accent text-on-accent`, hover `accent-hover`).
      The keyframe note becomes a 10px `warning-text` line under the left
      column only when it applies.
  - Right-click menu ("Start here" / "End here"): `bg-elevated border-line
    rounded-lg`, 12px medium items, hover per the rules, no glass.
- **Disabled:** `text-fg-disabled`, no hover, never opacity. Tooltips by
  `data-tip`, one word. No transitions; the spinner stays.

## Cuts (2026-11-30 / 12-01)

What for (Jasper): dead space in the middle of a recording, not only at its
start or end, cut out by hand or by sound. Every kept piece starts at its
handle since 2026-12-02 (the exact cut, `design/EXACT-CUT.md`); before, a
lossless cut landed on the keyframe before it.

- **Model**: the trim (start, end) plus cuts between them; what's kept is
  the pieces in between (`shared/video-cuts.ts`, unit-tested). A kept piece
  is at least 0.25 s, a cut at least 0.25 s (2026-12-01; 0.5 s before; a new
  X cut also as wide on screen as its two handles), the whole trim at least
  0.5 s. Cuts closer than a piece merge; a
  cut within a piece of the start or end moves that edge instead.
- **Look** (mockup `.superpowers/brainstorm/75146-1796044908/content/middle-cut-c-v5.html`,
  Jasper's corrections on it): each kept piece has its own purple frame (the
  6px bars above and below the strip); a cut is washed like the trimmed-off
  ends, frames and waveform; its sides are the pieces' own handles, 4px
  (2026-12-02; 6px, half the trim handles' 12px, before), with the grip
  line, on the cut's side, rounded toward it. A cut narrower on screen than
  its two handles gets handles half its width each, at least 2px, without
  the grip below 4px, so they never overlap; zooming in (below) gives them
  their width back. The playhead at a piece's end is drawn left of its time, against
  the handle's inner edge. While a handle is dragged each piece shows its own
  length.
- **Rules like the trim**: the playhead never stands inside a cut (a click
  in a cut moves its nearer handle there, the landing bracket shows it on
  hover; a handle pushes the playhead along; ←/→ step across; an edit that
  covers it moves it out); playback jumps over cuts.
- **X** (changeable): the smallest cut at the playhead; within 0.25 s of any
  handle it moves that handle to the playhead instead; on a cut's edge it
  takes the cut back. Tried: 2 s, 0.5 s, then the minimum; buttons for Cut
  and Auto cut, then keys only, then Auto cut as a button again.
- **⌘ held** (Ctrl on Windows) over a kept piece or its handles: a trash
  (`DANGER_ICON_BUTTON`) above the piece, at the time bubbles' height, cuts
  the piece out (it joins the cuts beside it or moves the trim's edge); not
  with one piece left. An invisible hot zone from the handles' outer top
  corners to the trash's top corners keeps it for 1 s after leaving the
  piece, so a straight move to it works (drawn red while its shape was set).
- **Auto cut** (C, or the button under Mute, which took Play / Pause's place:
  Space and a click on the video still play): a mode. The threshold is the
  clip's own, the split between room noise and voice in its levels (Otsu's
  method on the trim's level bytes, the middle of an empty gap), kept within
  -45 to -25 dB, -30 dB without a clear split; a global setting was tried and
  dropped. Silence = at or under it for 0.5 s or more (1 s until
  2026-12-01), 0.1 s kept next to the sound (a try, 2026-12-01: 0.25 s
  before, 0.05 s tried; none at the trim's edges; levels that stop up to a
  piece short of the file still reach its end); a blip over the line no
  longer than that padding doesn't split a pause (a 1.08 s pause was missed
  over one 50 ms slot a hair above the line). Run again: it rebuilds from
  the hand cuts, the edges it moved come back and the line starts where it
  was left; edges and cut handles dragged by hand stay put
  (`design/AUTO-CUT-REDO.md`). While on: the waveform shows even muted, a solid
  2px red line (`danger`) across it at the threshold with its dB at the right
  end (accent, dotted and dashed were tried) drags up / down and the cuts
  follow live on top of the edit from when it was turned on; hand edits are
  locked (handles, clicks that would move them, D / F / X, the ⌘ trash). C or
  the button again turns it off and keeps the cuts; Trim and Reset too.
- **Mute**: M (changeable); the choice is remembered for the next video
  (`lumia:video-muted`).
- **Saving**: `video:trim` takes the cuts; main tidies them the same way.
  Since 2026-12-02 each piece's start is re-encoded up to the next keyframe
  and joined with the copied rest (`cutWebmExact`, `design/EXACT-CUT.md`);
  the keyframe cut (each kept piece trimmed to a hidden part file, joined with
  ffmpeg's `concat` demuxer, `cutWebm`) is the fallback. The card's length
  subtracts the cuts.
- **Zoom** (2026-12-01, `design/FILMSTRIP-ZOOM.md`): ⌘-scroll zooms the
  strip around the pointer, down to one waveform bar per 50 ms level slot
  (about 18 s across the default window, whatever the clip's length); plain
  scroll pans; a bar under the strip shows the view.

## Measuring the keyframes

Planned: record the same 30s at 1s and 0.25s keyframes and compare; keep
0.25s if it adds no more than about 25%, otherwise try 0.5s.

Done 2026-12-01 by estimate instead, on a real 18 s recording made at
0.25 s: keyframes ~143 KB each, other frames ~1 KB, so the keyframes are
most of the file. Dropping keyframes only removes data, so the sizes at
wider spacings follow: 0.25 s 13.3 MB (+62% vs 1 s), 0.5 s 10.3 MB (+26%),
1 s 8.2 MB. Jasper picked 0.5 s. A real same-30 s check can still confirm
it.

Back to 1 s on 2026-12-02 (Jasper): with the exact cut, spacing no longer
sets the trim's precision, only how much each cut re-encodes (up to about
1.1 s) and how far a seek decodes; about 20% smaller files than 0.5 s by
the estimate above.

## Left to the builder

- Exact Tailwind classes within these rules; the hover rules decide the
  rest.
- How the image editor's zoom and History sit in the slot until its own
  review (keep them working, restyle minimally).

## Todo (Jasper, 2026-11-22: "save this as todo")

- ~~Keyframes every 0.25s~~: done as 0.5 s (2026-12-01, Measuring the
  keyframes), back to 1 s with the exact cut (2026-12-02).
- ~~Exact trim cut~~: built 2026-12-02 (`design/EXACT-CUT.md`).
