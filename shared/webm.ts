/* A small WebM (Matroska) reader and writer for the exact video cut
   (2026-12-02, design/EXACT-CUT.md). No DOM, no Electron: unit-tested.

   Reads what the bundled ffmpeg writes: the video track (codec, size,
   CodecPrivate, Colour) and every block's time, keyframe flag and data.
   Writes one video track, for the short re-encoded head of a kept piece,
   which ffmpeg then muxes and joins. Lacing isn't needed for video. */

const ID = {
  EBML: 0x1a45dfa3, EBMLVersion: 0x4286, EBMLReadVersion: 0x42f7, EBMLMaxIDLength: 0x42f2, EBMLMaxSizeLength: 0x42f3,
  DocType: 0x4282, DocTypeVersion: 0x4287, DocTypeReadVersion: 0x4285,
  Segment: 0x18538067, SeekHead: 0x114d9b74, Info: 0x1549a966, TimecodeScale: 0x2ad7b1, Duration: 0x4489,
  MuxingApp: 0x4d80, WritingApp: 0x5741,
  Tracks: 0x1654ae6b, TrackEntry: 0xae, TrackNumber: 0xd7, TrackUID: 0x73c5, TrackType: 0x83, FlagLacing: 0x9c,
  CodecID: 0x86, CodecPrivate: 0x63a2, Video: 0xe0, PixelWidth: 0xb0, PixelHeight: 0xba, Colour: 0x55b0,
  Cluster: 0x1f43b675, Timecode: 0xe7, SimpleBlock: 0xa3, BlockGroup: 0xa0, Block: 0xa1, ReferenceBlock: 0xfb,
  Cues: 0x1c53bb6b, Tags: 0x1254c367, Chapters: 0x1043a770, Attachments: 0x1941a469,
} as const

/** Elements that sit directly in the Segment: an unknown-size Cluster ends
 *  where one of them starts. */
const SEGMENT_CHILDREN = new Set<number>([
  ID.SeekHead, ID.Info, ID.Tracks, ID.Cluster, ID.Cues, ID.Tags, ID.Chapters, ID.Attachments,
])

export interface WebmBlock { track: number; timeMs: number; keyframe: boolean; data: Uint8Array }
export interface WebmVideoTrack {
  trackNumber: number
  codecId: string
  width: number
  height: number
  codecPrivate?: Uint8Array
  /** The raw body of the track's Colour element, copied as is. */
  colour?: Uint8Array
}

// ── Reading ────────────────────────────────────────────────────────────────

interface Head { id: number; size: number; unknown: boolean; start: number; end: number }

/** A variable-length integer at `pos`: its length and value (the marker
 *  bit kept for ids, dropped for sizes). */
function vint(b: Uint8Array, pos: number, keepMarker: boolean): { len: number; value: number; allOnes: boolean } {
  if (pos >= b.length) throw new Error('WebM: unexpected end')
  const first = b[pos]
  if (first === 0) throw new Error('WebM: bad variable-length integer')
  let len = 1
  while (!(first & (0x80 >> (len - 1)))) len++
  if (pos + len > b.length) throw new Error('WebM: unexpected end')
  let value = keepMarker ? first : first & (0xff >> len)
  let allOnes = value === (0xff >> len)
  for (let i = 1; i < len; i++) {
    value = value * 256 + b[pos + i]
    if (b[pos + i] !== 0xff) allOnes = false
  }
  return { len, value, allOnes: !keepMarker && allOnes }
}

function head(b: Uint8Array, pos: number, parentEnd: number): Head {
  const id = vint(b, pos, true)
  const size = vint(b, pos + id.len, false)
  const start = pos + id.len + size.len
  const end = size.allOnes ? parentEnd : start + size.value
  if (end > parentEnd || start > parentEnd) throw new Error('WebM: element runs past its parent')
  return { id: id.value, size: size.value, unknown: size.allOnes, start, end }
}

function uint(b: Uint8Array, h: Head): number {
  let v = 0
  for (let i = h.start; i < h.end; i++) v = v * 256 + b[i]
  return v
}

function str(b: Uint8Array, h: Head): string {
  let s = ''
  for (let i = h.start; i < h.end && b[i] !== 0; i++) s += String.fromCharCode(b[i])
  return s
}

/** Children of the element `from`..`to`, one by one. */
function* children(b: Uint8Array, from: number, to: number): Generator<Head> {
  let pos = from
  while (pos < to) {
    const h = head(b, pos, to)
    yield h
    if (h.end <= pos) throw new Error('WebM: element does not advance')
    pos = h.end
  }
}

function readVideoTrack(b: Uint8Array, tracks: Head): WebmVideoTrack | null {
  for (const e of children(b, tracks.start, tracks.end)) {
    if (e.id !== ID.TrackEntry) continue
    let trackNumber = 0, type = 0, codecId = '', width = 0, height = 0
    let codecPrivate: Uint8Array | undefined, colour: Uint8Array | undefined
    for (const c of children(b, e.start, e.end)) {
      if (c.id === ID.TrackNumber) trackNumber = uint(b, c)
      else if (c.id === ID.TrackType) type = uint(b, c)
      else if (c.id === ID.CodecID) codecId = str(b, c)
      else if (c.id === ID.CodecPrivate) codecPrivate = b.slice(c.start, c.end)
      else if (c.id === ID.Video) {
        for (const v of children(b, c.start, c.end)) {
          if (v.id === ID.PixelWidth) width = uint(b, v)
          else if (v.id === ID.PixelHeight) height = uint(b, v)
          else if (v.id === ID.Colour) colour = b.slice(v.start, v.end)
        }
      }
    }
    if (type === 1) return { trackNumber, codecId, width, height, ...(codecPrivate ? { codecPrivate } : {}), ...(colour ? { colour } : {}) }
  }
  return null
}

/** A Block / SimpleBlock body: track, time offset, flags, then the frame. */
function readBlock(b: Uint8Array, h: Head, clusterTime: number, scaleMs: number, simple: boolean, referenced: boolean): WebmBlock {
  const track = vint(b, h.start, false)
  const p = h.start + track.len
  if (p + 3 > h.end) throw new Error('WebM: short block')
  const rel = (b[p] << 8 | b[p + 1]) << 16 >> 16
  const flags = b[p + 2]
  const keyframe = simple ? (flags & 0x80) !== 0 : !referenced
  return { track: track.value, timeMs: (clusterTime + rel) * scaleMs, keyframe, data: b.slice(p + 3, h.end) }
}

/** The file's video track and blocks (all tracks', in file order). Throws on
 *  anything it can't make sense of; never loops on bad input. */
export function readWebm(bytes: Uint8Array): { timecodeScaleNs: number; video: WebmVideoTrack | null; blocks: WebmBlock[] } {
  if (bytes.length === 0) throw new Error('WebM: empty')
  let pos = 0
  const top = head(bytes, pos, bytes.length)
  if (top.id !== ID.EBML) throw new Error('WebM: not an EBML file')
  pos = top.end
  let segment: Head | null = null
  while (pos < bytes.length && !segment) {
    const h = head(bytes, pos, bytes.length)
    if (h.id === ID.Segment) segment = h
    pos = h.end
  }
  if (!segment) throw new Error('WebM: no Segment')

  let scaleNs = 1_000_000
  let video: WebmVideoTrack | null = null
  const blocks: WebmBlock[] = []
  pos = segment.start
  while (pos < segment.end) {
    const h = head(bytes, pos, segment.end)
    if (h.id === ID.Info) {
      for (const c of children(bytes, h.start, h.end)) if (c.id === ID.TimecodeScale) scaleNs = uint(bytes, c)
    } else if (h.id === ID.Tracks) {
      video = readVideoTrack(bytes, h)
    } else if (h.id === ID.Cluster) {
      // An unknown-size cluster runs to the next Segment-level element.
      let end = h.end
      let clusterTime = 0
      let p = h.start
      while (p < end) {
        const c = head(bytes, p, segment.end)
        if (h.unknown && SEGMENT_CHILDREN.has(c.id)) { end = p; break }
        const scaleMs = scaleNs / 1_000_000
        if (c.id === ID.Timecode) clusterTime = uint(bytes, c)
        else if (c.id === ID.SimpleBlock) blocks.push(readBlock(bytes, c, clusterTime, scaleMs, true, false))
        else if (c.id === ID.BlockGroup) {
          let block: Head | null = null, referenced = false
          for (const g of children(bytes, c.start, c.end)) {
            if (g.id === ID.Block) block = g
            else if (g.id === ID.ReferenceBlock) referenced = true
          }
          if (block) blocks.push(readBlock(bytes, block, clusterTime, scaleMs, false, referenced))
        }
        if (c.end <= p) throw new Error('WebM: element does not advance')
        p = c.end
      }
      pos = end
      continue
    }
    if (h.end <= pos) throw new Error('WebM: element does not advance')
    pos = h.end
  }
  return { timecodeScaleNs: scaleNs, video, blocks }
}

// ── Writing ────────────────────────────────────────────────────────────────

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

function idBytes(id: number): Uint8Array {
  const n = id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1
  return Uint8Array.from({ length: n }, (_, i) => Math.floor(id / 256 ** (n - 1 - i)) & 0xff)
}

function sizeBytes(size: number): Uint8Array {
  let n = 1
  while (size >= 2 ** (7 * n) - 1) n++
  if (n > 8) throw new Error('WebM: element too large')
  const out = new Uint8Array(n)
  let v = size
  for (let i = n - 1; i >= 0; i--) { out[i] = v & 0xff; v = Math.floor(v / 256) }
  out[0] |= 0x80 >> (n - 1)
  return out
}

function el(id: number, ...body: Uint8Array[]): Uint8Array {
  const payload = concat(body)
  return concat([idBytes(id), sizeBytes(payload.length), payload])
}

function uintEl(id: number, v: number): Uint8Array {
  const bytes: number[] = []
  do { bytes.unshift(v & 0xff); v = Math.floor(v / 256) } while (v > 0)
  return el(id, Uint8Array.from(bytes))
}

function floatEl(id: number, v: number): Uint8Array {
  const b = new Uint8Array(8)
  new DataView(b.buffer).setFloat64(0, v)
  return el(id, b)
}

function strEl(id: number, s: string): Uint8Array {
  return el(id, Uint8Array.from(s, ch => ch.charCodeAt(0) & 0x7f))
}

/** One video track's frames as a WebM file (times in ms, the first a
 *  keyframe). A new cluster whenever a frame's offset would pass a block's
 *  16-bit range. */
export function writeWebmVideo(o: {
  codecId: string
  width: number
  height: number
  codecPrivate?: Uint8Array
  colour?: Uint8Array
  durationMs: number
  frames: { timeMs: number; keyframe: boolean; data: Uint8Array }[]
}): Uint8Array {
  const ebml = el(ID.EBML,
    uintEl(ID.EBMLVersion, 1), uintEl(ID.EBMLReadVersion, 1), uintEl(ID.EBMLMaxIDLength, 4),
    uintEl(ID.EBMLMaxSizeLength, 8), strEl(ID.DocType, 'webm'), uintEl(ID.DocTypeVersion, 4), uintEl(ID.DocTypeReadVersion, 2))
  const info = el(ID.Info, uintEl(ID.TimecodeScale, 1_000_000), strEl(ID.MuxingApp, 'Lumia'), strEl(ID.WritingApp, 'Lumia'),
    floatEl(ID.Duration, o.durationMs))
  const video = el(ID.Video, uintEl(ID.PixelWidth, o.width), uintEl(ID.PixelHeight, o.height),
    ...(o.colour ? [el(ID.Colour, o.colour)] : []))
  const tracks = el(ID.Tracks, el(ID.TrackEntry,
    uintEl(ID.TrackNumber, 1), uintEl(ID.TrackUID, 1), uintEl(ID.FlagLacing, 0), uintEl(ID.TrackType, 1),
    strEl(ID.CodecID, o.codecId), ...(o.codecPrivate ? [el(ID.CodecPrivate, o.codecPrivate)] : []), video))

  const clusters: Uint8Array[] = []
  let clusterStart = 0
  let blocks: Uint8Array[] = []
  const flush = () => { if (blocks.length) clusters.push(el(ID.Cluster, uintEl(ID.Timecode, clusterStart), ...blocks)); blocks = [] }
  for (const f of o.frames) {
    const t = Math.round(f.timeMs)
    if (blocks.length === 0) clusterStart = t
    else if (t - clusterStart > 32_767) { flush(); clusterStart = t }
    const rel = t - clusterStart
    blocks.push(el(ID.SimpleBlock, Uint8Array.of(0x81, (rel >> 8) & 0xff, rel & 0xff, f.keyframe ? 0x80 : 0), f.data))
  }
  flush()
  return concat([ebml, el(ID.Segment, info, tracks, ...clusters)])
}
