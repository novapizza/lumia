# Live mic bars in the recording toolbar

Short design, 2026-11-30. Approved look: mockup `.superpowers/brainstorm/75146-1796044908/content/live-bars-real.html`, option C.

## Why

While recording with the Mic on, the toolbar should show that the mic hears you: a check before the recording starts (countdown) and while it runs. Today the Mic button only shows on / off.

## What

- **Mic on**: the Mic button's 16px icon is replaced by five live bars. Mic off keeps the `mic_off` icon; no microphone keeps the disabled `mic_off` as today. The on state (`OnStrip`), tooltip ("Mute") and aria labels stay.
- **Bars**: five bars, 2px wide, 1px apart, in the icon's 16×16 slot (x = 1 + 3i), centred vertically, heights even numbers from 2 to 14px. Colour: the icon's (`currentColor`, `fg-secondary`, `fg` under the pointer), so hover works as on every icon button. At rest they're 2px tall: a flat dashed line.
- **Real data, pitch bands**: each bar is a frequency band of the mic signal, low on the left, high on the right: 100–210, 210–440, 440–920, 920–1920, 1920–4000 Hz. A bar's level is the loudest FFT bin in its band, mapped from -90 dB (0) to -20 dB (1). Analyser: `fftSize` 2048, `smoothingTimeConstant` 0.5. One reading every 50 ms (the values the mockup used).
- **When it moves**: live in the countdown (once the mic stream is open; flat before) and while recording. **Flat while paused.** Not shown in the saving / saved / failed toasts (the bar isn't there).

## Approaches

1. **Recorder host → main → toolbar** (picked): the recorder host already holds the mic stream; it adds an analyser and sends the five levels every 50 ms; main forwards them to the toolbar, like `recorder:tick`. No new plumbing; 5 numbers, 20 times a second.
2. Direct `MessagePort` between the two windows: skips main, but Lumia has no port plumbing in its preload; extra code for no visible gain at this size.
3. The toolbar opens the mic itself: a second mic capture that could differ from the recorded one (default mic switched mid-recording) and drift from the Mic button's mute, which lives in the recorder host. Dropped.

## How (decided)

- New channel, not `toolbar:state` (that one sets React state): recorder host `recorder:levels` (five numbers 0..1) → main → toolbar `toolbar:levels`. The three IPC places per CLAUDE.md.
- The toolbar draws the bars as five elements whose heights are set through a ref, outside React state, so 20 updates a second cause no re-renders. No transitions (the bars are a live readout).
- The recorder host sends only while the mic track is enabled and the recorder isn't paused; the toolbar also draws flat while `paused` and whenever no reading has come for 200 ms (so a stopped sender never leaves bars frozen up).
- The band maths goes in a pure module (`shared/mic-bands.ts`, no imports), unit-tested: bands from a frequency-dB array, sample rate and FFT size; bar heights from levels.
- Own `AudioContext` + `AnalyserNode` in the recorder host, opened with the mic stream and closed in `teardownStreams`. PR #47 adds its own analyser for the waveform; whichever merges second can share one context.
- Branch off `master`, own PR (target 3.0.3). #47 also touches `RecorderHost.tsx`: expect a small conflict for the second to merge.

## Left to the builder

Exact names of the IPC methods and refs; where the 200 ms fallback timer lives.

## Not in scope

Saving these bands; a level meter anywhere else; the trim feature (next).
