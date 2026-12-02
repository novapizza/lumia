import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { Icon } from './Icon'
import { ICON_BUTTON, ACCENT_ICON_BUTTON, DANGER_ICON_BUTTON } from './button-classes'
import { OnStrip } from './OnStrip'
import { paintStrip, type StripSprite } from '../lib/filmstrip-build'
import { paintWaveform, WAVEFORM_BAND_PX } from '../lib/waveform-paint'
import { removePiece, snapOutOfCut, byteToDb, MIN_CUT_MS, MIN_PIECE_MS, type Cut } from '../../shared/video-cuts'
import { fullView, clampView, isZoomed, zoomAt, panBy, follow, visiblePart, maxZoomSpanMs, type View } from '../lib/filmstrip-zoom'
/** Format ms as m:ss.cc. Every time in the bar uses it: hundredths so a
 *  single-frame step (≈33 ms at the recorder's 30 fps) visibly changes the readout. */
export function formatPlayheadTime(ms: number): string {
  const totalCs = Math.max(0, Math.round(ms / 10))
  const cs = totalCs % 100
  const totalSec = Math.floor(totalCs / 100)
  return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

/** Format a length as seconds (17.53s), or 2m 05.30s past a minute, so it
 *  never reads like one of the timestamps around it. */
export function formatDuration(ms: number): string {
  const totalCs = Math.max(0, Math.round(ms / 10))
  const m = Math.floor(totalCs / 6000)
  const sec = (totalCs % 6000) / 100
  return m > 0 ? `${m}m ${sec.toFixed(2).padStart(5, '0')}s` : `${sec.toFixed(2)}s`
}

/** Track height in CSS px — the filmstrip is drawn at this height (tall
 *  enough for the frames to be readable). Tile width follows from it.
 *  60 (2026-11-23, was 70): with the 6px overhang above and below, the
 *  frame is as tall as the 72px button stacks either side. */
const TRACK_HEIGHT_PX = 60
/** Landing bracket: 12px wide, 2px taller than the track at each end. */
const BRACKET_W = 12
const BRACKET_H = TRACK_HEIGHT_PX + 4
/** A cut's handles: 4px (Jasper, 2026-12-02; half the trim handles' 12px,
 *  6px, from 2026-11-30). */
const CUT_HANDLE_W = 4
/** A cut narrower on screen than its two handles (Auto cut's can be, down
 *  to MIN_CUT_MS) gets narrower handles, half its width each, so they never
 *  overlap; at least this wide, so they stay visible and grabbable
 *  (2026-12-01). Zooming in gives them their full width back. */
const CUT_HANDLE_MIN_W = 2
/** The Cmd delete button's hot zone keeps it this long after leaving the
 *  piece (2026-11-30). */
const HOT_ZONE_MS = 1000
/** Gap from the strip's top to the delete button's bottom (its pb-[13px]). */
const HOT_ZONE_BUTTON_BOTTOM = 13
/** Zoom (2026-12-01, design/FILMSTRIP-ZOOM.md): a handle dragged past the
 *  strip's end scrolls the view, at the Dashboard's drag-select speeds (the
 *  step grows over EDGE px past the end, up to MAX_SCROLL_STEP a frame). */
const EDGE = 48
const MAX_SCROLL_STEP = 24
/** Zoom per wheel pixel: a mouse notch (~100px) about 1.2x; a trackpad
 *  pinch (Ctrl wheel on macOS) sends small steps, so it gets more each. */
const ZOOM_PER_PX = 0.002
const ZOOM_PER_PX_PINCH = 0.01
/** The ⌘ trash stays hidden this long after the last zoom step. */
const WHEEL_ZOOM_SETTLE_MS = 300
// The video editor's keys (Editor.tsx handles them) are in
// src/lib/editor-keys.ts and changeable in Settings › Hotkeys (2026-11-24).

/** Shortest selection the bar lets you make — matches MIN_TRIM_MS in main. */
export const MIN_TRIM_SELECTION_MS = 500

interface TrackProps {
  /** The filmstrip of the ORIGINAL recording (hooks/useFilmstrip.ts), or
   *  null while there is none yet: the track is empty until then. */
  filmstrip: StripSprite | null
  /** The mic's loudness (shared/audio-levels.ts), or null: older
   *  recordings and recordings without a mic have none. */
  levels: Uint8Array | null
  /** Draw the waveform over the strip: while the editor is unmuted. */
  showLevels: boolean
  durationMs: number
  currentMs: number
  startMs: number
  endMs: number
  /** Stretches cut out between start and end, sorted (2026-11-30). */
  cuts: Cut[]
  onChange: (startMs: number, endMs: number) => void
  onCutsChange: (cuts: Cut[]) => void
  /** The smallest cut at the track's current width (its two handles), for
   *  X's new cuts. */
  onMinCutMs: (ms: number) => void
  /** Auto cut mode's silence threshold (a byte on the levels' scale), or
   *  null when it's off: a line over the waveform, dragged up or down. */
  autoCutByte: number | null
  onAutoCutByte: (byte: number) => void
  onSeek: (ms: number) => void
  /** While a handle is dragged, the video shows that handle's frame
   *  (2026-11-23); `null` when the drag ends: back to the playhead. */
  onPreview: (ms: number | null) => void
  disabled: boolean
  /** The video is playing: the playhead shows its time bubble. */
  playing: boolean
}

interface ActionsProps {
  currentMs: number
  startMs: number
  endMs: number
  cuts: Cut[]
  durationMs: number
  /** Selection differs from what's applied — Apply is meaningful. */
  dirty: boolean
  /** A trim is currently applied to the recording. */
  hasAppliedTrim: boolean
  /** How far the applied cut starts before the picked start (keyframe snap). */
  snappedMs: number
  busy: boolean
  disabled: boolean
  onApply: () => void
  onReset: () => void
  /** Our own player controls (2026-11-22; the native ones are gone). */
  playing: boolean
  muted: boolean
  /** The recording has sound: only then is Mute shown. */
  hasAudio: boolean
  onToggleMute: () => void
  /** Auto cut mode (C): the button under Mute shows its on state. */
  autoCutOn: boolean
  onAutoCut: () => void
  /** Only recordings with the mic's levels can be cut by sound. */
  canAutoCut: boolean
  /** Auto cut's and Mute's keys as their tooltips show them (Settings › Hotkeys). */
  autoCutKey: string
  muteKey: string
}

/** A cut's edges: `ca<i>` its start (the end handle of the piece before),
 *  `cb<i>` its end (the start handle of the piece after). */
type DragTarget = 'start' | 'end' | 'seek' | `ca${number}` | `cb${number}`

/** A time over a point of the track, in the tooltip's styling with a
 *  little triangle pointing down at it (like QuickTime Player). It sits
 *  above the handles' 6px overhang, out into the video area. */
function TimeBubble({ left, ms }: { left: string; ms: number }) {
  return (
    <div
      className="absolute bottom-full mb-[13px] -translate-x-1/2 z-30 pointer-events-none px-2 py-1 rounded-md bg-tooltip ring-1 ring-inset ring-tooltip-ring text-on-tooltip text-xs font-medium tabular-nums whitespace-nowrap"
      style={{ left }}
    >
      {formatPlayheadTime(ms)}
      {/* The triangle: the ring colour, with the fill 1px inside it; both
          start on the bubble's 1px inset edge, which the fill opens. */}
      <span className="absolute left-1/2 top-full -mt-px -translate-x-1/2 w-0 h-0 border-x-[6px] border-x-transparent border-t-[6px] border-t-tooltip-ring" />
      <span className="absolute left-1/2 top-full -mt-[2px] -translate-x-1/2 w-0 h-0 border-x-[5px] border-x-transparent border-t-[5px] border-t-tooltip" />
    </div>
  )
}

/** The filmstrip, two handles for the trim range, a playhead, and the area
 *  outside the selection dimmed. */
function TrimTrack({
  filmstrip, levels, showLevels, durationMs, currentMs, startMs, endMs, cuts, onChange, onCutsChange, onMinCutMs, autoCutByte, onAutoCutByte, onSeek, onPreview, disabled, playing,
}: TrackProps) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragTarget | null>(null)
  // The same, as state, for the time bubbles (2026-11-22).
  const [dragging, setDragging] = useState<DragTarget | null>(null)
  /** Where in the handle it was grabbed (ms from the handle's edge), so the
   *  handle doesn't jump to put its edge under the cursor. */
  const grabOffsetRef = useRef(0)
  /** The pointer's x during a drag, for the edge scroll. */
  const lastXRef = useRef(0)
  /** A dragged cut's width when the drag started: its floor never goes
   *  above it, so pressing a cut made zoomed in, or a short one from Auto
   *  cut, doesn't widen it (2026-12-01). */
  const cutFloorRef = useRef(Infinity)
  // The stretch of the clip the bar shows (zoom, 2026-12-01): the whole clip
  // until ⌘-scroll zooms in. Every clip opens zoomed out.
  const [view, setView] = useState<View>(() => fullView(durationMs))
  useLayoutEffect(() => { setView(fullView(durationMs)) }, [durationMs])
  const viewEndMs = view.startMs + view.spanMs
  const zoomed = isZoomed(view, durationMs)
  const pct = (ms: number) => (view.spanMs > 0 ? ((ms - view.startMs) / view.spanMs) * 100 : 0)
  const pctIn = (ms: number) => Math.min(100, Math.max(0, pct(ms)))
  const inView = (ms: number) => ms >= view.startMs - 0.5 && ms <= viewEndMs + 0.5

  // The filmstrip is drawn from the recording's saved strip (2026-11-27; it
  // used to decode every frame again at each open, one seek per tile, and
  // show them one by one): one paint, before the bar's first frame when the
  // strip is there, and again at every width (cheap, so a resize needs no
  // settling wait). Measured and painted in layout effects for that.
  const filmstripRef = useRef<HTMLCanvasElement | null>(null)
  const [trackWidth, setTrackWidth] = useState(0)
  useLayoutEffect(() => {
    const el = trackRef.current
    if (!el) return
    const measure = () => setTrackWidth(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    const canvas = filmstripRef.current
    if (!canvas) return
    if (!filmstrip || trackWidth <= 0) { canvas.width = 0; canvas.height = 0; return }
    paintStrip(canvas, filmstrip, trackWidth, TRACK_HEIGHT_PX, { v: view, durationMs })
  }, [filmstrip, trackWidth, view, durationMs])
  // Zoomed in fully, one waveform bar per level slot; a resize changes that.
  const minSpanMs = maxZoomSpanMs(trackWidth)
  useLayoutEffect(() => { setView(v => clampView(v, durationMs, minSpanMs)) }, [durationMs, minSpanMs])
  // The waveform over the strip's bottom (2026-11-30): while unmuted, at
  // every width like the strip; gone at once on mute (no animation).
  const waveformRef = useRef<HTMLCanvasElement | null>(null)
  useLayoutEffect(() => {
    const canvas = waveformRef.current
    if (!canvas) return
    paintWaveform(canvas, showLevels ? levels : null, trackWidth, TRACK_HEIGHT_PX, { v: view, durationMs })
  }, [levels, showLevels, trackWidth, view, durationMs])

  // Cmd (Ctrl on Windows) held: every kept piece shows a delete button above
  // it, when there's more than one (Jasper, 2026-11-30). Read from every key and pointer event, like the
  // Dashboard's Cmd, so a key let go outside the window doesn't stick.
  const [modHeld, setModHeld] = useState(false)
  useEffect(() => {
    const mac = document.documentElement.classList.contains('mac')
    const fromEvent = (e: KeyboardEvent | PointerEvent) => setModHeld(mac ? e.metaKey : e.ctrlKey)
    const off = () => setModHeld(false)
    window.addEventListener('keydown', fromEvent, true)
    window.addEventListener('keyup', fromEvent, true)
    window.addEventListener('pointermove', fromEvent, true)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('keydown', fromEvent, true)
      window.removeEventListener('keyup', fromEvent, true)
      window.removeEventListener('pointermove', fromEvent, true)
      window.removeEventListener('blur', off)
    }
  }, [])

  // Not clamped to the track: the handles sit just outside it at the ends,
  // and applyDrag clamps every target anyway.
  const msAt = useCallback((clientX: number) => {
    const el = trackRef.current
    if (!el || durationMs <= 0) return 0
    const r = el.getBoundingClientRect()
    return Math.round(view.startMs + ((clientX - r.left) / r.width) * view.spanMs)
  }, [durationMs, view])
  // Zoomed, a drag stays inside the view: past the strip's end the view
  // scrolls instead (the edge scroll below), so the dragged handle never
  // leaves the strip (it would unmount and drop the drag).
  const dragMsAt = (clientX: number) => {
    const ms = msAt(clientX) - grabOffsetRef.current
    return zoomed ? Math.min(viewEndMs, Math.max(view.startMs, ms)) : ms
  }

  // The playhead never leaves the selection. A handle leaves it where it is
  // and only pushes it along when it runs into it; dragging the handle back
  // leaves the playhead where the push stopped.
  // Auto cut mode's threshold line is the only thing to drag then.
  const handlesLocked = autoCutByte !== null
  // With cuts (2026-11-30) every handle stays between its neighbours: a kept
  // piece at least MIN_PIECE_MS, a cut at least MIN_CUT_MS and as wide as its
  // two handles (12px), so the order start, cut, cut, …, end never changes.
  // Zoomed, the width in view counts: X's smallest cut shrinks with it.
  const minCutMs = Math.max(MIN_CUT_MS, trackWidth > 0 ? (2 * CUT_HANDLE_W / trackWidth) * view.spanMs : 0)
  useEffect(() => { onMinCutMs(Math.ceil(minCutMs)) }, [minCutMs, onMinCutMs])
  const applyDrag = useCallback((target: DragTarget, ms: number) => {
    if (target === 'start') {
      const s = Math.max(0, Math.min(ms, cuts[0] ? cuts[0].startMs - MIN_PIECE_MS : endMs - MIN_TRIM_SELECTION_MS))
      onChange(s, endMs)
      if (currentMs < s) onSeek(s)
    } else if (target === 'end') {
      const e = Math.min(durationMs, Math.max(ms, cuts.length ? cuts[cuts.length - 1].endMs + MIN_PIECE_MS : startMs + MIN_TRIM_SELECTION_MS))
      onChange(startMs, e)
      if (currentMs > e) onSeek(e)
    } else if (target === 'seek') {
      // Never into a cut: to the nearer edge of what's kept (2026-11-30).
      onSeek(snapOutOfCut(cuts, Math.min(endMs, Math.max(startMs, ms))))
    } else {
      const i = Number(target.slice(2))
      const c = cuts[i]
      if (!c) return
      const next = cuts.slice()
      const floor = Math.min(minCutMs, cutFloorRef.current)
      if (target[1] === 'a') {
        const lo = (cuts[i - 1]?.endMs ?? startMs) + MIN_PIECE_MS
        // Dragged by hand: the cut is the user's, this side pinned (Auto cut
        // won't merge silence into it, 2026-12-02).
        next[i] = { startMs: Math.round(Math.max(lo, Math.min(ms, c.endMs - floor))), endMs: c.endMs, pinStart: true, ...(c.pinEnd ? { pinEnd: true as const } : {}) }
      } else {
        const hi = (cuts[i + 1]?.startMs ?? endMs) - MIN_PIECE_MS
        next[i] = { startMs: c.startMs, endMs: Math.round(Math.min(hi, Math.max(ms, c.startMs + floor))), ...(c.pinStart ? { pinStart: true as const } : {}), pinEnd: true }
      }
      // A press that doesn't move the cut keeps it as it was (Auto cut's mark
      // too: only a real drag makes it the user's, code review 2026-12-02).
      if (next[i].startMs === c.startMs && next[i].endMs === c.endMs) next[i] = c
      onCutsChange(next)
      // Like a trim handle, a cut's handle pushes the playhead along when it
      // runs into it: the playhead never stands inside a cut.
      const n = next[i]
      if (currentMs > n.startMs && currentMs < n.endMs) onSeek(target[1] === 'a' ? n.startMs : n.endMs)
    }
  }, [startMs, endMs, cuts, minCutMs, durationMs, currentMs, onChange, onCutsChange, onSeek])
  // How far a dragged target can go (the same limits applyDrag keeps), for
  // the edge scroll: it stops where the handle stops.
  const dragRange = (t: DragTarget): { lo: number; hi: number } | null => {
    if (t === 'start') return { lo: 0, hi: cuts[0] ? cuts[0].startMs - MIN_PIECE_MS : endMs - MIN_TRIM_SELECTION_MS }
    if (t === 'end') return { lo: cuts.length ? cuts[cuts.length - 1].endMs + MIN_PIECE_MS : startMs + MIN_TRIM_SELECTION_MS, hi: durationMs }
    if (t === 'seek') return { lo: startMs, hi: endMs }
    const i = Number(t.slice(2))
    const c = cuts[i]
    if (!c) return null
    const floor = Math.min(minCutMs, cutFloorRef.current)
    return t[1] === 'a'
      ? { lo: (cuts[i - 1]?.endMs ?? startMs) + MIN_PIECE_MS, hi: c.endMs - floor }
      : { lo: c.startMs + floor, hi: (cuts[i + 1]?.startMs ?? endMs) - MIN_PIECE_MS }
  }
  const edgeMs = (t: DragTarget | null): number | null => {
    if (t === 'start') return startMs
    if (t === 'end') return endMs
    if (t && t !== 'seek') { const c = cuts[Number(t.slice(2))]; return c ? (t[1] === 'a' ? c.startMs : c.endMs) : null }
    return null
  }

  const onPointerDown = (target: DragTarget) => (e: React.PointerEvent) => {
    if (disabled || e.button !== 0) return // left button only (the right-click menu was removed, 2026-11-23)
    e.stopPropagation()
    e.preventDefault()
    // Auto cut mode: the handles don't move by hand (Jasper, 2026-12-01);
    // a press on one does nothing, a press on the strip only seeks.
    if (handlesLocked && target !== 'seek') return
    const ms = msAt(e.clientX)
    const edge = edgeMs(target)
    grabOffsetRef.current = edge !== null && target !== 'seek' ? ms - edge : 0
    // A press outside the selection grabs the nearest handle and moves it
    // there, so the drag that follows keeps moving that handle.
    if (target === 'seek' && !handlesLocked) {
      if (ms < startMs) target = 'start'
      else if (ms > endMs) target = 'end'
      else {
        // In a cut: its nearer handle, as outside the trim (2026-11-30).
        const i = cuts.findIndex(c => ms > c.startMs && ms < c.endMs)
        if (i >= 0) target = ms - cuts[i].startMs <= cuts[i].endMs - ms ? `ca${i}` : `cb${i}`
      }
    }
    const pressedCut = target.startsWith('c') ? cuts[Number(target.slice(2))] : undefined
    cutFloorRef.current = pressedCut ? pressedCut.endMs - pressedCut.startMs : Infinity
    dragRef.current = target
    setDragging(target)
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* ignore */ }
    lastXRef.current = e.clientX
    applyDrag(target, dragMsAt(e.clientX))
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return
    // The button is up but no pointerup reached us: Electron drops it when
    // the release happens over a window drag region (title bar) or outside
    // the window. End the drag instead of following a cursor that let go.
    if ((e.buttons & 1) === 0) { dragRef.current = null; setDragging(null); return }
    lastXRef.current = e.clientX
    applyDrag(dragRef.current, dragMsAt(e.clientX))
  }
  const onPointerUp = () => { dragRef.current = null; setDragging(null) }
  // The video follows a dragged handle, and returns to the playhead after.
  const previewMs = dragging === 'seek' ? null : edgeMs(dragging)
  useEffect(() => { onPreview(previewMs) }, [previewMs, onPreview])
  // Also end it if the capture is lost or the window loses focus mid-drag.
  useEffect(() => {
    const end = () => { dragRef.current = null; setDragging(null) }
    window.addEventListener('blur', end)
    return () => window.removeEventListener('blur', end)
  }, [])

  // The latest numbers for the listeners below, which outlive renders.
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const latestRef = useRef({ view, durationMs, minSpanMs, trackWidth, applyDrag, dragRange })
  latestRef.current = { view, durationMs, minSpanMs, trackWidth, applyDrag, dragRange }

  // ⌘-scroll (Ctrl on Windows; a pinch is a Ctrl wheel too) zooms around the
  // pointer; plain scroll pans while zoomed. A native listener: React's
  // wheel handler is passive and can't keep the page from taking it.
  const [wheelZooming, setWheelZooming] = useState(false)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const mac = document.documentElement.classList.contains('mac')
    let settle: ReturnType<typeof setTimeout> | undefined
    const onWheel = (e: WheelEvent) => {
      const { view: v, durationMs: d, minSpanMs: min, trackWidth: w } = latestRef.current
      const track = trackRef.current
      if (!track || d <= 0 || w <= 0) return
      const unit = e.deltaMode === 1 ? 16 : 1 // lines, from some mice on Windows
      if (mac ? e.metaKey || e.ctrlKey : e.ctrlKey) {
        e.preventDefault()
        const r = track.getBoundingClientRect()
        const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
        const k = mac && e.ctrlKey && !e.metaKey ? ZOOM_PER_PX_PINCH : ZOOM_PER_PX
        const factor = Math.exp(-e.deltaY * unit * k)
        setView(cur => zoomAt(cur, cur.startMs + frac * cur.spanMs, factor, d, min))
        setWheelZooming(true)
        clearTimeout(settle)
        settle = setTimeout(() => setWheelZooming(false), WHEEL_ZOOM_SETTLE_MS)
        return
      }
      if (!isZoomed(v, d)) return
      e.preventDefault()
      const px = (Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit
      setView(cur => panBy(cur, (px / w) * cur.spanMs, d))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { el.removeEventListener('wheel', onWheel); clearTimeout(settle) }
  }, [])

  // The playhead leaving the view (playback, ←/→) takes the view along:
  // forward it lands at the left edge, back at the right. Not during a drag.
  // Playing counts as forward, so play from before the view jumps once.
  const prevMsRef = useRef(currentMs)
  useEffect(() => {
    const forward = playing || currentMs >= prevMsRef.current
    prevMsRef.current = currentMs
    if (dragRef.current) return
    setView(v => follow(v, currentMs, durationMs, forward))
  }, [currentMs, durationMs, playing])

  // A drag past the strip's end while zoomed scrolls the view, faster the
  // further past, and keeps the dragged handle at the view's edge.
  useEffect(() => {
    if (dragging === null || !zoomed) return
    let raf = 0
    const tick = () => {
      const track = trackRef.current
      const { view: v, durationMs: d, trackWidth: w, applyDrag: apply, dragRange: rangeOf } = latestRef.current
      const target = dragRef.current
      const range = target ? rangeOf(target) : null
      if (track && target && range && w > 0) {
        const r = track.getBoundingClientRect()
        // Where the dragged edge is, not the pointer: a handle at the view's
        // edge is drawn past the strip, and grabbing it mustn't scroll.
        const x = lastXRef.current - (grabOffsetRef.current / v.spanMs) * w
        const past = x < r.left ? x - r.left : x > r.right ? x - r.right : 0
        const viewEnd = v.startMs + v.spanMs
        // Not past the handle's own limit: the view stops where it stops.
        const room = past < 0 ? Math.max(0, v.startMs - range.lo) : Math.max(0, range.hi - viewEnd)
        if (past !== 0 && room > 0) {
          const stepMs = (Math.ceil(MAX_SCROLL_STEP * Math.min(1, Math.abs(past) / EDGE)) / w) * v.spanMs
          const next = panBy(v, Math.sign(past) * Math.min(stepMs, room), d)
          if (next.startMs !== v.startMs) {
            latestRef.current = { ...latestRef.current, view: next }
            setView(next)
            apply(target, past < 0 ? next.startMs : next.startMs + next.spanMs)
          }
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [dragging, zoomed])

  // The strip's corners are rounded, except on a side whose handle has come
  // within its own width (12px) of that end: its straight inner edge would
  // leave a gap against the curve (2026-11-22).
  // Zoomed, a side where the view doesn't reach the clip's real end is
  // square too: the clip goes on past it (2026-12-01).
  const squareLeft = trackWidth > 0 && (view.startMs > 0.5 || (pct(startMs) / 100) * trackWidth < BRACKET_W)
  const squareRight = trackWidth > 0 && (viewEndMs < durationMs - 0.5 || (1 - pct(endMs) / 100) * trackWidth < BRACKET_W)
  const corners = `${squareLeft ? 'rounded-l-none' : 'rounded-l-md'} ${squareRight ? 'rounded-r-none' : 'rounded-r-md'}`

  // Hovering outside the selection previews where a click would put the
  // nearest handle. Hidden over the handles themselves and while dragging.
  // Kept as the pointer's x, so a pan or zoom under a resting pointer
  // moves the time with it (2026-12-01).
  const [hoverX, setHoverX] = useState<number | null>(null)
  const hoverMs = hoverX === null ? null : msAt(hoverX)
  // The piece whose Cmd delete button shows (Jasper, 2026-11-30): the piece
  // under the pointer, its handles counting as the piece. Leaving it, the
  // hot zone (a trapezoid from the piece's outer handle edges up to the
  // button) keeps it for HOT_ZONE_MS, so a straight move to the button
  // doesn't lose it on the way; on the button it stays; anywhere else it goes.
  const [shownPiece, setShownPiece] = useState<number | null>(null)
  const zoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clearZone = () => { if (zoneTimerRef.current) clearTimeout(zoneTimerRef.current); zoneTimerRef.current = null }
  useEffect(() => clearZone, [])
  const onTrackPointerMove = (e: React.PointerEvent) => {
    onPointerMove(e)
    const target = e.target as HTMLElement
    // On the button: keep it (a narrow piece is thinner than the button).
    if (target.closest?.('[data-piece-delete]')) { clearZone(); return }
    // In the hot zone: keep it for HOT_ZONE_MS from entering, then let go.
    if (target.closest?.('[data-piece-hotzone]')) {
      setHoverX(null)
      if (!zoneTimerRef.current) zoneTimerRef.current = setTimeout(() => { zoneTimerRef.current = null; setShownPiece(null) }, HOT_ZONE_MS)
      return
    }
    clearZone()
    const overHandle = target.closest?.('[role="slider"]') as HTMLElement | null
    const ms = msAt(e.clientX)
    setHoverX(disabled || dragRef.current || overHandle ? null : e.clientX)
    // A handle's piece: the trim start's is the first, a cut's start handle
    // ends piece i, its end handle starts piece i + 1, the trim end's is the last.
    const t = overHandle?.dataset.target
    const piece = disabled || dragRef.current ? null
      : t ? (t === 'start' ? 0 : t === 'end' ? cuts.length : Number(t.slice(2)) + (t[1] === 'b' ? 1 : 0))
      : pieces.findIndex(p => ms >= p.startMs && ms <= p.endMs)
    setShownPiece(piece === null || piece < 0 ? null : piece)
  }
  const onTrackPointerLeave = () => { setHoverX(null); clearZone(); setShownPiece(null) }

  // Kept pieces and every handle, start to end (2026-11-30).
  const pieces: Cut[] = []
  {
    let from = startMs
    for (const c of cuts) { pieces.push({ startMs: from, endMs: c.startMs }); from = c.endMs }
    pieces.push({ startMs: from, endMs })
  }
  const cutHandleW = (c: Cut) => trackWidth > 0
    ? Math.max(CUT_HANDLE_MIN_W, Math.min(CUT_HANDLE_W, ((c.endMs - c.startMs) / view.spanMs) * trackWidth / 2))
    : CUT_HANDLE_W
  const handles: { target: DragTarget; ms: number; faces: 'start' | 'end'; label: string; width: number }[] = [
    { target: 'start', ms: startMs, faces: 'start', label: 'Trim start', width: BRACKET_W },
    ...cuts.flatMap((c, i) => [
      { target: `ca${i}` as DragTarget, ms: c.startMs, faces: 'end' as const, label: 'Cut start', width: cutHandleW(c) },
      { target: `cb${i}` as DragTarget, ms: c.endMs, faces: 'start' as const, label: 'Cut end', width: cutHandleW(c) },
    ]),
    { target: 'end', ms: endMs, faces: 'end', label: 'Trim end', width: BRACKET_W },
  ]
  const playheadAtPieceEnd = pieces.some(p => Math.abs(currentMs - p.endMs) < 1)
  const draggedHandle = dragging && dragging !== 'seek' ? handles.find(h => h.target === dragging) ?? null : null

  const hoverCut = hoverMs === null ? undefined : cuts.find(c => hoverMs > c.startMs && hoverMs < c.endMs)
  const landing = hoverMs === null || handlesLocked || !inView(hoverMs) ? null
    : hoverMs < startMs ? { ms: Math.max(0, hoverMs), side: 'start' as const }
    : hoverMs > endMs ? { ms: Math.min(durationMs, hoverMs), side: 'end' as const }
    // In a cut: the nearer cut handle would land there. Its start is the end
    // handle of the piece before ("]"), its end the start handle after ("[").
    : hoverCut ? { ms: hoverMs, side: hoverMs - hoverCut.startMs <= hoverCut.endMs - hoverMs ? 'end' as const : 'start' as const }
    : null

  return (
    // 16px side margin: room for the handles, which stick out 12px past the
    // strip's ends. 6px above and below: the frame bars overhang it by 6px.
    <div ref={wrapRef} className="relative px-4 py-1.5">
      <div
        ref={trackRef}
        // Rounded 6px (2026-11-22): on the strip's own layers, not with
        // overflow-hidden here, which would clip the handles and bubbles.
        className={`relative bg-content ${corners}`}
        style={{ height: TRACK_HEIGHT_PX }}
        onPointerDown={onPointerDown('seek')}
        onPointerMove={onTrackPointerMove}
        onPointerLeave={onTrackPointerLeave}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
      >
        {/* Filmstrip: evenly spaced frames of the original recording */}
        <canvas
          ref={filmstripRef}
          className={`absolute inset-0 w-full h-full pointer-events-none ${corners}`}
          aria-hidden="true"
        />
        {/* The mic's waveform: over the frames, under the outside dims, the
            purple frame and the playhead, so it fades with the frames. */}
        <canvas
          ref={waveformRef}
          className={`absolute inset-0 w-full h-full pointer-events-none ${corners}`}
          aria-hidden="true"
        />
        {/* Auto cut mode's threshold (2026-12-01): a 2px solid red (danger, like the playhead) line across
            the waveform at the height a bar of that level reaches, so the
            bars under it are what counts as silence. Its 10px grab band
            drags it up or down (the resize up/down pointer); its level in
            dB at the right end. */}
        {autoCutByte !== null && levels && (() => {
          const lineBottom = Math.round((autoCutByte / 255) * (WAVEFORM_BAND_PX - 1))
          const byteAt = (clientY: number) => {
            const el = trackRef.current
            if (!el) return autoCutByte
            const fromBottom = el.getBoundingClientRect().bottom - clientY - 1
            return Math.max(0, Math.min(255, Math.round((fromBottom / (WAVEFORM_BAND_PX - 1)) * 255)))
          }
          return (
            <div
              className="absolute inset-x-0 h-2.5 z-20 cursor-ns-resize"
              style={{ bottom: lineBottom - 4 }}
              data-tip="Silence"
              onPointerDown={e => {
                if (disabled || e.button !== 0) return
                e.stopPropagation(); e.preventDefault()
                try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* ignore */ }
                onAutoCutByte(byteAt(e.clientY))
              }}
              onPointerMove={e => {
                e.stopPropagation()
                if (!(e.currentTarget as HTMLElement).hasPointerCapture?.(e.pointerId)) return
                onAutoCutByte(byteAt(e.clientY))
              }}
            >
              <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-0.5 bg-danger pointer-events-none" />
              <div className="absolute right-1.5 bottom-full mb-0.5 px-1.5 py-0.5 rounded-md bg-tooltip ring-1 ring-inset ring-tooltip-ring text-on-tooltip text-[10px] font-medium tabular-nums whitespace-nowrap pointer-events-none">
                {Math.round(byteToDb(autoCutByte))} dB
              </div>
            </div>
          )
        })()}
        {/* Outside the selection: darkened in dark mode (70% black), lightened
            in light mode (70% white), so the cut-off frames sink into the bar
            (2026-11-22; dark was 65% black, then washed white and undone). */}
        <div className={`absolute inset-y-0 left-0 ${squareLeft ? '' : 'rounded-l-md'} bg-black/70 in-[.light]:bg-white/70 pointer-events-none`} style={{ width: `${pctIn(startMs)}%` }} />
        <div className={`absolute inset-y-0 right-0 ${squareRight ? '' : 'rounded-r-md'} bg-black/70 in-[.light]:bg-white/70 pointer-events-none`} style={{ width: `${100 - pctIn(endMs)}%` }} />
        {/* Cuts (2026-11-30): washed like the trimmed-off ends. */}
        {cuts.map((c, i) => {
          const part = visiblePart(c.startMs, c.endMs, view)
          return part && <div key={i} className="absolute inset-y-0 bg-black/70 in-[.light]:bg-white/70 pointer-events-none" style={{ left: `${pct(part.fromMs)}%`, width: `${pct(part.toMs) - pct(part.fromMs)}%` }} />
        })}
        {/* The strip's edge (2026-11-22): a 1px `line-subtle` ring just
            outside the strip, on the bar (an inset one over the frames read
            too strong: the see-through line let the frames shine through).
            The purple frame's bars and the handles cover it where the
            selection is; its corners follow the strip's. */}
        <div className={`absolute inset-0 ring-1 ring-line-subtle pointer-events-none ${corners}`} />
        {/* Playhead: a thin red line, 2px `danger` (Jasper, 2026-11-22).
            Tried before: white, white with a dark edge, accent 2 / 3 / 4px
            with white or line-strong edges. Under the purple frame and
            handles. */}
        {/* At the end of a kept piece (a cut's start, the trim's end) the
            line sits left of its time, against the handle's inner edge: drawn
            right of it, it went under that piece's end handle (2026-11-30). */}
        {inView(currentMs) && (
          <div
            className="absolute inset-y-0 w-0.5 bg-danger pointer-events-none"
            style={{ left: `calc(${pct(currentMs)}% - ${playheadAtPieceEnd ? 2 : 0}px)` }}
          />
        )}
        {/* Selection frame */}
        {/* The purple frame: plain accent bars, no shadow (2026-11-23,
            shadows tried and dropped). */}
        {/* One per kept piece: a cut splits the frame (2026-11-30). */}
        {pieces.map((p, i) => {
          const part = visiblePart(p.startMs, p.endMs, view)
          return part && (
            <div
              key={i}
              className="absolute -top-1.5 -bottom-1.5 border-y-[6px] border-accent pointer-events-none"
              style={{ left: `${pct(part.fromMs)}%`, width: `${pct(part.toMs) - pct(part.fromMs)}%` }}
            />
          )
        })}
        {/* Where a click would land the nearest handle, drawn as a bracket
             opening toward what stays: "[" for start, "]" for end (mirrored).
             Its 2px arms sit right against the filmstrip's top and bottom
             edges, its vertical stroke sits where the handle's inner edge
             will, and the arm tips are round. Corner radius = its 2px
             overhang, so the curve never reaches into the strip (same rule
             as the handles: 6px radius, 6px overhang). SVG because CSS
             borders can't round the open ends. */}
        {landing && (
          <svg
            className={`absolute -top-0.5 text-accent pointer-events-none ${landing.side === 'end' ? '-scale-x-100' : ''}`}
            width={BRACKET_W}
            height={BRACKET_H}
            viewBox={`0 0 ${BRACKET_W} ${BRACKET_H}`}
            style={{ left: `calc(${pct(landing.ms)}% - ${landing.side === 'start' ? 2 : BRACKET_W - 2}px)` }}
            aria-hidden="true"
          >
            {/* Centerline of a 2px stroke: 1px in from each edge, 1px corner
                arcs (2px outside radius), round caps reaching the full width */}
            <path
              d={`M ${BRACKET_W - 1} 1 H 2 A 1 1 0 0 0 1 2 V ${BRACKET_H - 2} A 1 1 0 0 0 2 ${BRACKET_H - 1} H ${BRACKET_W - 1}`}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            />
          </svg>
        )}
        {/* Handles */}
        {/* A cut's edges are the pieces' own handles: the end handle of the
            piece before it and the start handle of the piece after, both on
            the cut's side, like the trim handles on the trimmed-off side. */}
        {handles.filter(hd => inView(hd.ms) || hd.target === dragging).map(({ target: h, ms, faces, label, width }) => (
          <div
            key={h}
            role="slider"
            data-target={h}
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={durationMs}
            aria-valuenow={ms}
            className={`absolute -top-1.5 -bottom-1.5 bg-accent flex items-center justify-center ${
              faces === 'start' ? 'rounded-l-md -translate-x-full' : 'rounded-r-md'
            } ${disabled || handlesLocked ? '' : 'cursor-ew-resize'}`}
            aria-disabled={handlesLocked || undefined}
            style={{ left: `${pct(ms)}%`, width }}
            onPointerDown={onPointerDown(h)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onLostPointerCapture={onPointerUp}
          >
            {/* A solid mix of on-accent into the accent (2026-11-27; it
                was on-accent at 60% opacity: colours shift, they don't
                fade). No grip on a handle narrowed below 4px: it would fill it. */}
            {width >= 4 && <div className="w-0.5 h-3 rounded bg-[color-mix(in_srgb,var(--color-on-accent)_60%,var(--color-accent))]" />}
          </div>
        ))}
        {/* With Cmd held, a delete button over each kept piece's middle,
            above the frame's overhang where the time bubbles sit: that piece
            is cut out too (it joins the cuts beside it, or moves the trim's
            edge). Not with one piece: something is always kept. Grey at
            rest, red under the pointer, like every delete. */}
        {/* The hot zone (invisible; it was transparent red while Jasper set
            its shape, 2026-11-30): from the outer top corners of the piece's handles
            (they stand 6px above the strip; the zone fills down to the
            strip's top between them) up to the button's top corners, so the
            button sits inside it
            (the button is above it and takes its own clicks). Only the
            polygon takes the pointer. */}
        {modHeld && !wheelZooming && !disabled && !handlesLocked && dragging === null && pieces.length > 1 && shownPiece !== null && pieces[shownPiece] && trackWidth > 0 && (() => {
          const p = pieces[shownPiece]
          const part = visiblePart(p.startMs, p.endMs, view)
          if (!part) return null
          const px = (ms: number) => ((ms - view.startMs) / view.spanMs) * trackWidth
          const l = px(part.fromMs) - (shownPiece === 0 ? BRACKET_W : CUT_HANDLE_W)
          const r = px(part.toMs) + (shownPiece === pieces.length - 1 ? BRACKET_W : CUT_HANDLE_W)
          const mid = px((part.fromMs + part.toMs) / 2)
          const h = HOT_ZONE_BUTTON_BOTTOM + 32
          return (
            <svg className="absolute bottom-full left-0 overflow-visible pointer-events-none z-20" width={trackWidth} height={h} aria-hidden="true">
              <polygon
                data-piece-hotzone
                className="fill-transparent pointer-events-auto"
                points={`${l},${h} ${l},${h - 6} ${mid - 16},0 ${mid + 16},0 ${r},${h - 6} ${r},${h}`}
              />
            </svg>
          )
        })()}
        {/* Only over the piece under the pointer. The button stands on a
            see-through strip down to the track's top, inside the track's own
            element, so moving up to it never leaves the track (which would
            clear the hover and take the button away). */}
        {modHeld && !wheelZooming && !disabled && !handlesLocked && dragging === null && pieces.length > 1 && pieces.map((p, i) => {
          const part = shownPiece === i ? visiblePart(p.startMs, p.endMs, view) : null
          return part && (
          <div
            key={i}
            data-piece-delete
            className="absolute bottom-full pb-[13px] -translate-x-1/2 z-30"
            style={{ left: `${pct((part.fromMs + part.toMs) / 2)}%` }}
            onPointerDown={e => e.stopPropagation()}
          >
            <button
              type="button"
              className={DANGER_ICON_BUTTON}
              onClick={() => {
                const next = removePiece({ startMs, endMs, cuts }, i)
                if (!next) return
                onChange(next.startMs, next.endMs)
                onCutsChange(next.cuts)
              }}
              data-tip="Remove"
              aria-label="Cut this part out"
            >
              <Icon name="delete" className="text-[16px]" />
            </button>
          </div>
          )
        })}
        {/* Time bubbles, QuickTime-style (2026-11-22): the start time over
            the start handle while it's dragged, the end time over the end
            handle, the playhead's time over the playhead while the video
            plays or the playhead is dragged. Centred on the handle (it sits
            12px outside its line) or on the playhead line. */}
        {draggedHandle && <TimeBubble left={`calc(${pct(draggedHandle.ms)}% ${draggedHandle.faces === 'start' ? '-' : '+'} ${draggedHandle.width / 2}px)`} ms={draggedHandle.ms} />}
        {/* The landing bracket gets its time too (2026-11-23), the triangle
            on the bracket's vertical stroke (1px outside the time's line). */}
        {landing && dragging === null && <TimeBubble left={`calc(${pct(landing.ms)}% ${landing.side === 'start' ? '-' : '+'} 1px)`} ms={landing.ms} />}
        {/* While a handle is dragged, each kept piece's length sits in its
            middle, over the frames (2026-11-22, one length for the selection;
            per piece since cuts, 2026-11-30). Tooltip styling, no triangle. */}
        {draggedHandle && pieces.map((p, i) => {
          const part = visiblePart(p.startMs, p.endMs, view)
          return part && (
            <div
              key={i}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none px-2 py-1 rounded-md bg-tooltip ring-1 ring-inset ring-tooltip-ring text-on-tooltip text-xs font-medium tabular-nums whitespace-nowrap"
              style={{ left: `${(pct(part.fromMs) + pct(part.toMs)) / 2}%` }}
            >
              {formatDuration(p.endMs - p.startMs)}
            </div>
          )
        })}
        {(dragging === 'seek' || (playing && dragging === null)) && inView(currentMs) && <TimeBubble left={`calc(${pct(currentMs)}% ${playheadAtPieceEnd ? '-' : '+'} 1px)`} ms={currentMs} />}
      </div>
      {zoomed && <ZoomIndicator view={view} durationMs={durationMs} onView={setView} />}
    </div>
  )
}

/** Where the zoomed view is in the clip (2026-12-01): a 6px thumb under the
 *  strip, centred in the trim bar's bottom padding (the 10px row under the
 *  frame's 6px overhang). `fg-disabled`, `fg-tertiary` while dragged (Jasper:
 *  4px in `line` was almost invisible). Drag it to pan; a press beside it
 *  centres the view there. */
function ZoomIndicator({ view, durationMs, onView }: { view: View; durationMs: number; onView: (v: View) => void }) {
  const rowRef = useRef<HTMLDivElement | null>(null)
  const grabRef = useRef<{ x: number; startMs: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const widthPct = (view.spanMs / durationMs) * 100
  const thumbW = `max(${widthPct}%, 16px)`
  const frac = durationMs > view.spanMs ? view.startMs / (durationMs - view.spanMs) : 0
  const end = () => { grabRef.current = null; setDragging(false) }
  return (
    <div
      ref={rowRef}
      className="absolute left-4 right-4 top-full h-2.5"
      onPointerDown={e => {
        if (e.button !== 0) return
        e.preventDefault()
        const row = rowRef.current
        if (!row) return
        const r = row.getBoundingClientRect()
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ }
        let startMs = view.startMs
        if (!(e.target as HTMLElement).closest('[data-zoom-thumb]')) {
          // Beside the thumb: centre the view there, then drag from there.
          const ms = ((e.clientX - r.left) / r.width) * durationMs
          startMs = clampView({ startMs: ms - view.spanMs / 2, spanMs: view.spanMs }, durationMs, 0).startMs
          onView({ startMs, spanMs: view.spanMs })
        }
        grabRef.current = { x: e.clientX, startMs }
        setDragging(true)
      }}
      onPointerMove={e => {
        const g = grabRef.current
        const row = rowRef.current
        if (!g || !row) return
        if ((e.buttons & 1) === 0) { end(); return }
        const dMs = ((e.clientX - g.x) / row.getBoundingClientRect().width) * durationMs
        onView(panBy({ startMs: g.startMs, spanMs: view.spanMs }, dMs, durationMs))
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <div
        data-zoom-thumb
        className={`absolute top-[1.5px] h-1.5 rounded-full ${dragging ? 'bg-fg-tertiary' : 'bg-fg-disabled'}`}
        style={{ width: thumbW, left: `calc((100% - ${thumbW}) * ${frac})` }}
      />
    </div>
  )
}

/** The trim bar's controls (2026-11-22, compact layout): play / pause and
 *  mute stacked left of the filmstrip, Trim and Reset stacked right of it,
 *  all 32px icon buttons. A button that can't act shows disabled rather
 *  than going, so the stacks keep their shape. */
function SideControls({ side, ...p }: ActionsProps & { side: 'left' | 'right' }) {
  const isFullRange = p.startMs <= 0 && p.endMs >= p.durationMs && p.cuts.length === 0
  if (side === 'left') {
    return (
      // Mute over Auto cut (2026-12-01; Play / Pause was on top until then:
      // Space and a click on the video play and pause).
      <div className="flex flex-col gap-2 flex-shrink-0">
        <button
          onClick={p.onToggleMute}
          disabled={!p.hasAudio}
          className={ICON_BUTTON}
          data-tip={!p.hasAudio ? 'No sound' : `${p.muted ? 'Unmute' : 'Mute'}${p.muteKey ? ` (${p.muteKey})` : ''}`}
          aria-label={!p.hasAudio ? 'The video has no sound' : p.muted ? 'Unmute' : 'Mute'}
        >
          <Icon name={p.muted || !p.hasAudio ? 'volume_off' : 'volume_up'} className="text-[16px]" />
        </button>
        <button
          onClick={p.onAutoCut}
          disabled={p.disabled || p.busy || !p.canAutoCut}
          aria-pressed={p.autoCutOn}
          className={`${ICON_BUTTON} group/on relative`}
          data-tip={!p.canAutoCut ? 'No levels' : p.autoCutKey ? `Auto cut (${p.autoCutKey})` : 'Auto cut'}
          aria-label={!p.canAutoCut ? 'Auto cut needs a recording made with the Mic on' : p.autoCutOn ? 'Stop cutting silences' : 'Cut the silences out'}
        >
          <Icon name="auto_cut" className="text-[16px]" />
          {p.autoCutOn && <OnStrip />}
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2 flex-shrink-0">
      <button
        onClick={p.onApply}
        disabled={p.disabled || p.busy || !p.dirty || (isFullRange && !p.hasAppliedTrim)}
        className={ACCENT_ICON_BUTTON}
        data-tip={p.busy ? 'Trimming…' : 'Trim'}
        aria-label="Cut the video to the selection (the original is kept)"
      >
        {p.busy
          ? <Icon name="progress_activity" className="text-[16px] animate-spin" />
          : <Icon name="cut" className="text-[16px]" />}
      </button>
      <button
        onClick={p.onReset}
        disabled={p.disabled || p.busy || !(p.hasAppliedTrim || p.dirty)}
        className={ICON_BUTTON}
        data-tip="Reset"
        aria-label={p.hasAppliedTrim ? 'Remove the trim and use the full video' : 'Discard selection changes'}
      >
        <Icon name="restart_alt" className="text-[16px]" />
      </button>
    </div>
  )
}

/** How long the pointer may rest before the floating controls fade out. */
const CONTROLS_IDLE_MS = 3000
/** The fade itself: Tailwind classes for a floating control, shown or not.
 *  300ms opacity, none under reduced motion (a motion Jasper asked for). */
export const autoHideClass = (shown: boolean) =>
  `transition-opacity duration-300 ease-out motion-reduce:transition-none ${shown ? 'opacity-100' : 'opacity-0 pointer-events-none'}`

export interface AutoHide {
  shown: boolean
  /** Spread on each floating control: the pointer on it or keyboard focus
   *  in it keeps everything shown. */
  hold: {
    onPointerEnter: () => void
    onPointerLeave: () => void
    onFocus: () => void
    onBlur: (e: React.FocusEvent<HTMLElement>) => void
  }
}

/** Auto-hide for the editors' floating controls: the video trim bar
 *  (2026-11-23; a round close button shared it for a while) and the image
 *  toolbar (2026-11-25). Shown on load; fade out when the pointer rests for
 *  CONTROLS_IDLE_MS or `busy` turns on (video: playback starts; image: a
 *  stroke starts or the text box opens); back on any pointer move in the
 *  window or when `busy` turns off. While `ignoreMoves` is on (image: a
 *  stroke is being drawn, the pointer moves all the time) pointer moves
 *  don't bring them back. Never hide while the pointer is on one of them
 *  (they hide after it leaves and rests) or one has keyboard focus, nor
 *  while `keepShown` is on (image: the sticker panel is open, 2026-11-26);
 *  the idle wait starts again when it goes off. */
export function useAutoHideControls(busy: boolean, ignoreMoves = false, keepShown = false): AutoHide {
  const [shown, setShown] = useState(true)
  const overRef = useRef(false)
  const focusRef = useRef(false)
  const keepRef = useRef(keepShown)
  keepRef.current = keepShown
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hideSoon = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      if (!overRef.current && !focusRef.current && !keepRef.current) setShown(false)
    }, CONTROLS_IDLE_MS)
  }, [])
  useEffect(() => {
    if (keepShown) { clearTimeout(timerRef.current); setShown(true) }
    else hideSoon()
  }, [keepShown, hideSoon])
  const ignoreMovesRef = useRef(ignoreMoves)
  ignoreMovesRef.current = ignoreMoves
  useEffect(() => {
    const onMove = () => { if (ignoreMovesRef.current) return; setShown(true); hideSoon() }
    window.addEventListener('pointermove', onMove)
    hideSoon()
    return () => { window.removeEventListener('pointermove', onMove); clearTimeout(timerRef.current) }
  }, [hideSoon])
  const wasBusyRef = useRef(busy)
  useEffect(() => {
    if (busy === wasBusyRef.current) return
    wasBusyRef.current = busy
    if (busy) {
      clearTimeout(timerRef.current)
      if (!overRef.current && !focusRef.current && !keepRef.current) setShown(false)
    } else {
      setShown(true)
      hideSoon()
    }
  }, [busy, hideSoon])
  const hold = useMemo<AutoHide['hold']>(() => ({
    onPointerEnter: () => { overRef.current = true },
    onPointerLeave: () => { overRef.current = false; hideSoon() },
    onFocus: () => { focusRef.current = true; setShown(true) },
    onBlur: e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) { focusRef.current = false; hideSoon() } },
  }), [hideSoon])
  return { shown, hold }
}

/** Trim bar at the bottom of the video editor: the controls stacked either
 *  side of the filmstrip. Purely presentational: the Editor owns the
 *  numbers and talks to main, and the auto-hide (useAutoHideControls). */
export default function VideoTrimBar({ autoHide, ...props }: TrackProps & ActionsProps & { autoHide: AutoHide }) {
  return (
    // The toolbar layer with an inside top edge, like the AppBar's bottom
    // one (2026-11-22; it was glass).
    // Final 2026-11-23: floating over the video, 20px in from the
    // window's sides (the AppBar's edge offset: traffic lights, gear), 24px
    // up from the bottom; was a full-width bar under it
    // (`flex-shrink-0 bg-toolbar edge-t`). The whole group fades as one.
    <div
      // The edge is drawn inside (ring-inset, 2026-11-23), like the AppBar's
      // edge line: the 10px padding runs from the bar's outer edge, so a
      // time bubble overlaps it by 2px, as the Upload menu does the AppBar.
      className={`absolute left-(--mx) right-(--mx) bottom-(--my) z-20 rounded-lg bg-toolbar ring-1 ring-inset ring-line select-none ${autoHideClass(autoHide.shown)}`}
      {...autoHide.hold}
    >
      {/* No row under the strip (2026-11-22): the bubbles show the time
          while playing or dragging, the callout the length. 10px all round
          (2026-11-23), the AppBar buttons' space above and below on its
          52px bar; buttons to a fully extended trim arm 10px too (gap-1.5
          + the 4px the track's px-4 leaves beside a 12px handle). */}
      <div className="flex items-center gap-1.5 p-2.5">
        <SideControls side="left" {...props} />
        <div className="flex-1 min-w-0"><TrimTrack {...props} /></div>
        <SideControls side="right" {...props} />
      </div>
    </div>
  )
}
