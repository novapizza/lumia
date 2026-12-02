# Auto cut, run again (2026-12-02)

Status: approved by Jasper 2026-12-02; building.

## Why

Turning Auto cut on started from everything on the strip, its own earlier
cuts and moved trim edges included, so a lower line could only add cuts,
never take one away. Jasper: after a trim (or Auto cut off and on), turning
Auto cut on again and lowering the line should give the clip back.

## Approaches

- **Mark Auto cut's work, keep hand edits** (picked): Auto cut's cuts carry
  `auto: true`, the edges it moved are remembered; a rerun rebuilds from the
  hand cuts and the remembered edges.
- Rebuild from the edit before the first Auto cut: simpler, but X cuts, ⌘
  trash and dragged handles made afterwards are lost on a rerun; dropped.

## Design

- **Marked cuts**: cuts from Auto cut have `auto: true`. X, the ⌘ trash and
  Auto cut's cut merging with a hand cut give hand cuts (no mark); dragging a
  handle of a marked cut takes its mark off.
- **Remembered edges** (`autoEdges: { startMs?, endMs?, startCuts?,
  endCuts? }`): when Auto cut moves a trim edge (silence against it), the
  edge's place before, and the hand cuts the move swallowed (they lie beyond
  the new edge; a rerun puts them back, code review 2026-12-02); dragging
  that edge by hand forgets both.
- **Merged cuts are the user's** (Jasper, 2026-12-02, after the review
  showed the cost): when Auto cut's cut merges with a hand cut (an X cut
  inside a pause, the ⌘ trash between two of its cuts), the whole merged cut
  is a hand cut and a rerun never changes it, a lower line included. Known
  limit, chosen over remembering each cut's hand parts. A press on a cut's
  handle that doesn't move it keeps its mark.
- **Edges set by hand stay put** (Jasper, 2026-12-02: an end dragged out
  into a silent stretch snapped back every time Auto cut came on): dragging
  an edge, D / F, or an X / ⌘ trash that moves it pins that side
  (`autoEdges.startPinned` / `endPinned`, saved). Auto cut never moves a
  pinned edge and leaves silence right against it (within a piece) alone;
  silences inside the clip are cut as usual. Reset brings back the applied
  trim's pins; removing the trim clears them.
- **Cut handles set by hand stay put** (Jasper, 2026-12-02: a cut's start
  dragged in from 6.7 s to 8.52 s snapped back every time Auto cut came on,
  the quiet stretch merging into the cut again): dragging a cut's handle pins
  that side (`cuts[].pinStart` / `pinEnd`, saved). Auto cut leaves silence
  against a pinned side (within a piece) alone; X cuts and undragged cuts
  merge as before. A merge keeps the pins of the sides it keeps.
- **Remembered level** (`autoByte`): the line's last level; Auto cut on again
  starts the line there instead of the clip's own pick.
- **Rerun**: the base is the hand cuts and the edges with any remembered
  place restored; the line's silences are added to it (`shared/video-cuts.ts`
  `autoBase`, `autoCutEdit`, unit-tested). A lower line therefore removes
  cuts and gives edges back.
- **Saved** with the trim (`trim.cuts[].auto`, `trim.autoEdges`,
  `trim.autoByte`), so it works after Trim and after reopening the clip.
  Changing only marks doesn't make the trim dirty (the file would be the
  same).

## Non-goals

Undo history for Auto cut runs; showing marked cuts differently on the strip;
remembering silences taken back with X (a rerun at the same line adds them
again); saving a changed line level or remembered edge when the cuts don't
change (they aren't part of the trim's dirty check).
