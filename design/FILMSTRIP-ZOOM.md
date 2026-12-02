# Filmstrip zoom (2026-12-01)

Status: approved by Jasper 2026-12-01, to build.

## Why

On long recordings (Jasper's 8 min one) the trim bar fits the whole clip
into its width: about 0.45 s per pixel. Auto cut leaves kept pieces down to
0.25 s between its cuts, so they come out under a pixel, their two handles
on top of each other. Jasper wants to zoom in and see them. What he judges
a cut by is the sound: waveform and cuts. Frames don't need more detail.

## Approaches

- **A. Zoom the strip itself** (picked): the bar shows a stretch of the
  clip; everything on it (waveform, cuts, handles, playhead) is drawn for
  that stretch, so a cut can be fixed where it's spotted.
- B. A second, zoomed lane above the strip: overview kept, but a taller bar
  and two of every handle.
- C. A loupe while a key is held: look only, no editing.

## Design

- **Zoom**: ⌘-scroll (Ctrl-scroll on Windows) over the bar zooms in / out
  around the pointer (the time under it stays under it). A trackpad pinch
  sends the same Ctrl wheel, so it zooms too. Fully out is today's view;
  fully in is one waveform bar (3px) per 50 ms level slot, the levels' own
  detail. Clips too short to zoom don't.
- **Pan**: plain scroll over the bar, sideways or up / down, moves the view
  while zoomed. Not zoomed, the wheel does nothing (as today).
- **Where you are**: while zoomed, a 6px bar under the strip, in the trim
  bar's bottom padding (centred in it), shows the stretch in view:
  `fg-disabled`, `rounded-full`, no track fill; `fg-tertiary` while
  dragged (Jasper: the first try, 4px in `line` like the app's scrollbar,
  was almost invisible). Drag the thumb to pan; a press beside it centres
  the view there. Gone when fully zoomed out.
- **Editing zoomed**: handles, cuts, X, the ⌘ trash and the Auto cut line
  work as they do now, at the zoomed scale. The smallest X cut follows the
  width in view (its two handles), so zoomed in it reaches the 0.5 s
  minimum. Dragging a handle (or the playhead) past the strip's end scrolls
  the view, at the Dashboard's drag-select speeds (48px edge, up to 24px a
  frame).
- **Playing / stepping**: when the playhead leaves the view (playback,
  ←/→), the view jumps along: forward puts the playhead at the left edge,
  backward at the right.
- **Strip edges**: a side of the strip where the view doesn't reach the
  clip's real start / end is square (the clip goes on); the rounded
  corners stay for the real ends.
- **Off-view**: stretches (dims, cuts, purple frame bars) are drawn only for
  their part in view; points (handles, playhead, landing bracket) only when
  in view. The ⌘ trash and a piece's length sit over the middle of the
  piece's part in view.
- **Frames**: slots stay one per 16:9 tile, laid along the zoomed clip, each
  the nearest of the 20 saved frames (repeats when zoomed in).
- **⌘ trash** hides while ⌘-scrolling, so zooming doesn't flash it.
- **Per clip**: every clip opens fully zoomed out; the zoom isn't kept.

## Non-goals

Sharper frames when zoomed (decoding more), the keyframe snap of small
pieces (see VIDEO-EDITOR.md › Todo), zoom keys.

## Left to the builder

Zoom speed per wheel notch / pinch step, the thumb's minimum width.
