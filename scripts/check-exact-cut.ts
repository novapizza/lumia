/* Manual check of the exact cut's ffmpeg side on the shipped minimal ffmpeg
   (design/EXACT-CUT-PLAN.md, Task 3). Not part of `pnpm test`.

     node --experimental-strip-types scripts/check-exact-cut.ts <recording.webm> <S-E> [<S-E> …]

   Runs the real argument lists (electron/exact-cut-args.ts) on the 3.1.0
   app's ffmpeg, reads the extracts with shared/webm.ts, and stands in for
   the editor's WebCodecs with dev's ffmpeg-static (libvpx) for the head
   video only. Prints each piece's P / K, the joined length against the plan,
   and any timestamp warning from the join. Work files go to a temp folder. */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { extractVideoArgs, headAudioArgs, headMuxArgs, tailArgs, joinArgs, EXTRACT_REACH_MS } from '../electron/exact-cut-args.ts'
import { readWebm } from '../shared/webm.ts'
import { keyframesAround, planPiece, ffconcatList, withinJoinTolerance } from '../shared/exact-cut.ts'

const MIN = '/Applications/Lumia.app/Contents/Resources/ffmpeg'
const FULL: string = createRequire(import.meta.url)('ffmpeg-static')
const [src, ...ranges] = process.argv.slice(2)
if (!src || ranges.length === 0) { console.error('usage: check-exact-cut.ts <recording.webm> <S-E> …'); process.exit(2) }
const pieces = ranges.map(r => { const [s, e] = r.split('-').map(Number); return { sMs: s, eMs: e } })
const dir = mkdtempSync(join(tmpdir(), 'exact-cut-'))

function run(bin: string, args: string[]): string {
  const r = spawnSync(bin, ['-hide_banner', '-nostats', ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`${bin === MIN ? 'minimal' : 'full'} ffmpeg failed: ${args.join(' ')}\n${r.stderr}`)
  return r.stderr
}
const sec = (ms: number) => (ms / 1000).toFixed(3)
const hasAudio = /Audio:/.test(spawnSync(MIN, ['-hide_banner', '-i', src], { encoding: 'utf8' }).stderr)

try {
  const parts: { path: string; durationMs: number }[] = []
  pieces.forEach(({ sMs, eMs }, i) => {
    const extract = join(dir, `src${i}.webm`)
    run(MIN, extractVideoArgs(src, extract, sMs, Math.min(eMs, sMs + EXTRACT_REACH_MS)))
    const w = readWebm(new Uint8Array(readFileSync(extract)))
    const around = keyframesAround(w.blocks, sMs, eMs, w.video?.trackNumber)
    if (!around) throw new Error(`piece ${i}: no keyframe at or before ${sMs}`)
    const plan = planPiece(sMs, eMs, around.pMs, around.kMs)
    console.log(`piece ${i}: S ${sMs} E ${eMs} | extract starts ${w.blocks[0]?.timeMs}, ${w.video?.codecId} ${w.video?.width}x${w.video?.height} | P ${around.pMs} K ${around.kMs}`)
    if (plan.head) {
      const { fromMs, toMs } = plan.head
      const hv = join(dir, `hv${i}.webm`), ha = join(dir, `ha${i}.webm`), h = join(dir, `h${i}.webm`)
      // Stand-in for WebCodecs: decode from P, encode S..K, video only.
      run(FULL, ['-y', '-ss', sec(around.pMs), '-i', src, '-ss', sec(fromMs - around.pMs), '-t', sec(toMs - fromMs),
        '-map', '0:v', '-c:v', w.video?.codecId === 'V_VP8' ? 'libvpx' : 'libvpx-vp9', '-pix_fmt', 'yuv420p',
        '-b:v', '20M', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-g', '9999', '-f', 'webm', hv])
      if (hasAudio) run(MIN, headAudioArgs(src, ha, around.pMs, fromMs, toMs))
      run(MIN, headMuxArgs(hv, hasAudio ? ha : null, h))
      parts.push({ path: h, durationMs: toMs - fromMs })
    }
    if (plan.tail) {
      const t = join(dir, `t${i}.webm`)
      run(MIN, tailArgs(src, t, plan.tail.fromMs, plan.tail.toMs))
      parts.push({ path: t, durationMs: plan.tail.toMs - plan.tail.fromMs })
    }
  })
  const list = join(dir, 'list.txt')
  writeFileSync(list, ffconcatList(parts))
  const out = join(dir, 'out.webm')
  const log = run(MIN, joinArgs(list, out))
  const planned = pieces.reduce((n, p) => n + p.eMs - p.sMs, 0)
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(spawnSync(FULL, ['-hide_banner', '-i', out], { encoding: 'utf8' }).stderr)
  const actual = m ? (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 : NaN
  const warn = /non.?monoton/i.test(log)
  // Decoded at the frames' own times in ms: the null muxer's default frame
  // rate time base merges frames closer than a tick and warns about it.
  const decodeErrors = spawnSync(FULL, ['-v', 'error', '-i', out, '-fps_mode', 'passthrough', '-enc_time_base', '1:1000', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.trim()
  console.log(`parts ${parts.length} | planned ${planned} ms | joined ${Math.round(actual)} ms | within tolerance ${withinJoinTolerance(actual, planned, parts.length - 1)} | timestamp warning ${warn} | decode errors ${decodeErrors ? decodeErrors.slice(0, 200) : 'none'}`)
} finally {
  if (process.env.KEEP) console.log('work files kept in', dir)
  else rmSync(dir, { recursive: true, force: true })
}
