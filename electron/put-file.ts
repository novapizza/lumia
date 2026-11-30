// One PUT of a file on disk with its Content-Length, streamed (2026-11-30).
// No Electron imports: unit-tested.
//
// Google Drive's resumable upload takes the bytes in one PUT with a
// Content-Length. This used to go through Electron's net.request with a
// hand-set Content-Length, which Electron 42 refuses before sending
// (net::ERR_INVALID_ARGUMENT), so every Drive upload of a file from disk
// failed in 3.0. Node's fetch takes the header with a stream body: the file
// is read as it's sent, never held whole in memory.
import { createReadStream } from 'node:fs'
import { Readable } from 'node:stream'

export async function putFile(
  url: string,
  contentType: string,
  filePath: string,
  size: number,
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': contentType, 'Content-Length': String(size) },
    body: Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>,
    // Required by Node's fetch for a stream body.
    duplex: 'half',
  } as RequestInit & { duplex: 'half' })
  return { ok: res.ok, status: res.status, body: await res.text() }
}
