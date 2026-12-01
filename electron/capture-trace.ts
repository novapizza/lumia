/**
 * Hotkey → overlay-visible timeline for image captures. One log line per
 * capture session, e.g.
 *
 *   [capture-trace] region 162ms · start +23 @23 · hide +0 @23 · grab +46 @69 · … · reveal +15 @162
 *
 * Each mark shows its own step (`+`, since the latest mark before it) and the
 * time since the hotkey (`@`) (2026-12-01; only the time since the start
 * before, which read as if every step had been slow). Timing starts at the
 * hotkey when traceHotkey() was called (the work before the capture function,
 * e.g. saving the last-used mode, shows as `start`), else at traceBegin().
 * Cheap enough to leave on: a handful of performance.now() calls per capture
 * and one console line. No Electron imports: the format is unit-tested.
 */
let session: { label: string; t0: number; marks: [string, number][]; pending: number } | null = null
let hotkeyAt: number | null = null

/** A hotkey (or tray item) for a capture was pressed: the next traceBegin()
 *  counts from here. */
export function traceHotkey(): void {
  hotkeyAt = performance.now()
}

/** The hotkey's action is over: a capture that never began its trace (the
 *  scroll hotkey, a cancelled one) mustn't leave its time for the next. */
export function traceHotkeyEnd(): void {
  hotkeyAt = null
}

export function traceBegin(label: string): void {
  const now = performance.now()
  const t0 = hotkeyAt ?? now
  hotkeyAt = null
  session = { label, t0, marks: [], pending: 0 }
  if (now > t0) session.marks.push(['start', Math.round(now - t0)])
}

export function traceMark(name: string): void {
  if (session) session.marks.push([name, Math.round(performance.now() - session.t0)])
}

/** Expect `n` more traceMark()s (one per overlay reveal) before the line is
 *  printed by traceSettle(). */
export function traceExpect(n: number): void {
  if (session) session.pending += n
}

/** Record one awaited event; flushes the line once every expected event has
 *  landed. */
export function traceSettle(name: string): void {
  if (!session) return
  traceMark(name)
  if (--session.pending <= 0) traceFlush()
}

export function traceFlush(): void {
  if (!session) return
  const s = session
  session = null
  console.log(`[capture-trace] ${formatTrace(s.label, Math.round(performance.now() - s.t0), s.marks)}`)
}

/** The line: label and total, then each mark as `name +step @since-hotkey`.
 *  A mark's step counts from the latest mark before it, never below 0
 *  (reveals on several displays can land out of order). */
export function formatTrace(label: string, totalMs: number, marks: [string, number][]): string {
  let latest = 0
  const parts = marks.map(([name, at]) => {
    const step = Math.max(0, at - latest)
    latest = Math.max(latest, at)
    return `${name} +${step} @${at}`
  })
  return [`${label} ${totalMs}ms`, ...parts].join(' · ')
}
