/* The exact video cut's editor-window side (2026-12-02, design/EXACT-CUT.md).

   Main extracts the raw video around each kept piece's start (from the
   keyframe P before it). Here each extract is read (shared/webm.ts), decoded
   from P with WebCodecs, and the stretch from the piece's start S to the next
   keyframe K re-encoded in the source's codec, the frame on screen at S
   first, as a keyframe. The head goes back to main as a small WebM; main
   adds its audio, copies the tails and joins. Any failure throws, and the
   caller falls back to the keyframe cut. */
import { readWebm, writeWebmVideo, type WebmBlock, type WebmVideoTrack } from '../../shared/webm'
import { keyframesAround, planPiece, headEncoderConfig, EXTRACT_REACH_MS } from '../../shared/exact-cut'
import { mediaUrl } from './filmstrip-build'

/** Frames waiting in the decoder or the encoder before more are decoded. */
const MAX_QUEUED = 4

function checkAbort(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Trim cancelled', 'AbortError')
}

/** The head of one piece: frames of `track` decoded from P (the first block),
 *  re-encoded from `sMs` to before `toMs`, times starting at 0. */
async function encodeHead(track: WebmVideoTrack, blocks: WebmBlock[], sMs: number, toMs: number, fps: number, signal: AbortSignal): Promise<Uint8Array> {
  const enc = headEncoderConfig(track.codecId, track.width, track.height, fps)
  const decConfig: VideoDecoderConfig = { codec: enc.codec, codedWidth: track.width, codedHeight: track.height }
  if (!(await VideoDecoder.isConfigSupported(decConfig)).supported) throw new Error(`Can't decode ${enc.codec}`)
  if (!(await VideoEncoder.isConfigSupported(enc)).supported) throw new Error(`Can't encode ${enc.codec} at ${track.width}×${track.height}`)
  checkAbort(signal)

  const out: { timeMs: number; keyframe: boolean; data: Uint8Array }[] = []
  let failure: unknown = null
  const encoder = new VideoEncoder({
    output: chunk => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      out.push({ timeMs: chunk.timestamp / 1000, keyframe: chunk.type === 'key', data })
    },
    error: e => { failure = e },
  })
  encoder.configure(enc)

  // The frame on screen at S waits here until the first frame after S shows
  // it isn't followed by another one at or before S; it goes in first, at 0.
  let atStart: VideoFrame | null = null
  let started = false
  const sUs = sMs * 1000
  const toUs = toMs * 1000
  const encode = (frame: VideoFrame, timestampUs: number) => {
    // An encoder that already failed throws on encode(): drop the frame.
    if (encoder.state !== 'configured') { frame.close(); return }
    const moved = new VideoFrame(frame, { timestamp: timestampUs })
    frame.close()
    encoder.encode(moved, { keyFrame: !started })
    moved.close()
    started = true
  }
  const decoder = new VideoDecoder({
    output: frame => {
      if (failure || signal.aborted) { frame.close(); return }
      if (frame.timestamp <= sUs) { atStart?.close(); atStart = frame; return }
      if (frame.timestamp >= toUs) { frame.close(); return }
      if (atStart) { encode(atStart, 0); atStart = null }
      encode(frame, frame.timestamp - sUs)
    },
    error: e => { failure = e },
  })
  decoder.configure(decConfig)
  // Only a few frames in flight: an old 4K 60 fps recording's 1.7 s head
  // would otherwise queue about 100 frames of ~12 MB at once (code review,
  // 2026-12-02).
  const roomToDecode = async () => {
    while (!failure && !signal.aborted && (decoder.decodeQueueSize > MAX_QUEUED || encoder.encodeQueueSize > MAX_QUEUED)) {
      await new Promise(r => setTimeout(r, 5))
    }
  }
  try {
    for (const b of blocks) {
      if (b.timeMs >= toMs) break
      await roomToDecode()
      checkAbort(signal)
      if (failure) throw failure
      decoder.decode(new EncodedVideoChunk({ type: b.keyframe ? 'key' : 'delta', timestamp: Math.round(b.timeMs * 1000), data: b.data }))
    }
    await decoder.flush()
    if (atStart) { encode(atStart, 0); atStart = null }
    await encoder.flush()
    if (failure) throw failure
    checkAbort(signal)
    if (out.length === 0 || !out[0].keyframe) throw new Error('The head came out empty')
    return writeWebmVideo({
      codecId: track.codecId, width: track.width, height: track.height,
      ...(track.colour ? { colour: track.colour } : {}),
      durationMs: toMs - sMs, frames: out,
    })
  } finally {
    ;(atStart as VideoFrame | null)?.close()
    if (decoder.state !== 'closed') decoder.close()
    if (encoder.state !== 'closed') encoder.close()
  }
}

/** Make the heads for `pieces` of a recording and hand them to main. Resolves
 *  the job id for `videoTrim` once every piece is done; rejects on any
 *  failure or on `signal` (the job is cancelled in main either way). */
export async function makeExactJob(
  historyId: string,
  pieces: { startMs: number; endMs: number }[],
  o: { signal: AbortSignal; fps: number; onProgress: (done: number, total: number) => void },
): Promise<string> {
  const api = window.electronAPI
  if (!api?.videoExactPrep || typeof VideoEncoder === 'undefined') throw new Error('Exact cut not available')
  const prep = await api.videoExactPrep(historyId, pieces.map(p => ({ sMs: p.startMs, eMs: p.endMs })))
  if (!prep.ok) throw new Error(prep.error)
  const jobId = prep.jobId
  try {
    checkAbort(o.signal)
    for (const { index, path } of prep.sources) {
      const { startMs: sMs, endMs: eMs } = pieces[index]
      const res = await fetch(mediaUrl(path), { signal: o.signal })
      if (!res.ok) throw new Error(`Couldn't read the recording (${res.status})`)
      const w = readWebm(new Uint8Array(await res.arrayBuffer()))
      if (!w.video) throw new Error('No video track')
      const around = keyframesAround(w.blocks, sMs, eMs, w.video.trackNumber)
      if (!around) throw new Error('No keyframe before the cut')
      // No keyframe within reach and the piece runs past it: the extract
      // doesn't hold the whole head.
      if (around.kMs === null && eMs > sMs + EXTRACT_REACH_MS) throw new Error('Keyframes too far apart')
      const plan = planPiece(sMs, eMs, around.pMs, around.kMs)
      const head = plan.head
        ? await encodeHead(w.video, w.blocks.filter(b => b.track === w.video!.trackNumber), plan.head.fromMs, plan.head.toMs, o.fps, o.signal)
        : null
      checkAbort(o.signal)
      const sent = await api.videoExactHead(jobId, index, around.pMs, around.kMs, head)
      if (!sent.ok) throw new Error("Couldn't hand the head over")
      o.onProgress(index + 1, prep.sources.length)
    }
    return jobId
  } catch (err) {
    void api.videoExactCancel(jobId)
    throw err
  }
}
