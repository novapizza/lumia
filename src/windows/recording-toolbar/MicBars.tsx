import { useEffect, useRef } from 'react'
import { barHeight, MIC_STALE_MS } from '../../../shared/mic-bands'

/** The live mic bars in the Mic button, in place of its icon while the Mic is
 *  on (2026-11-30, design/LIVE-MIC-BARS.md): five pitch bands, low on the
 *  left, 2px wide and 1px apart in the 16px icon slot, centred, in the icon's
 *  colour. Flat (2px, a dashed line) while not `live` (paused) and when no
 *  reading came for MIC_STALE_MS. Heights are set on the elements directly,
 *  so 20 readings a second cause no re-render; no transition, it's a live
 *  readout. */
export function MicBars({ live }: { live: boolean }) {
  const barsRef = useRef<(HTMLSpanElement | null)[]>([])
  const liveRef = useRef(live)

  const setHeights = (heights: number[]) => {
    barsRef.current.forEach((el, i) => {
      if (!el) return
      const h = heights[i] ?? 2
      el.style.height = `${h}px`
      el.style.top = `${(16 - h) / 2}px`
    })
  }
  const flat = () => setHeights([2, 2, 2, 2, 2])

  useEffect(() => {
    liveRef.current = live
    if (!live) flat()
  }, [live])

  useEffect(() => {
    let stale: ReturnType<typeof setTimeout> | null = null
    window.electronAPI?.onToolbarLevels?.((levels) => {
      if (!liveRef.current) return
      setHeights(levels.map(barHeight))
      if (stale) clearTimeout(stale)
      stale = setTimeout(flat, MIC_STALE_MS)
    })
    return () => {
      if (stale) clearTimeout(stale)
      window.electronAPI?.removeAllListeners?.('toolbar:levels')
    }
  }, [])

  return (
    <span className="relative block w-4 h-4" aria-hidden="true">
      {[0, 1, 2, 3, 4].map(i => (
        <span
          key={i}
          ref={el => { barsRef.current[i] = el }}
          className="absolute w-[2px] bg-current"
          style={{ left: 1 + 3 * i, top: 7, height: 2 }}
        />
      ))}
    </span>
  )
}
