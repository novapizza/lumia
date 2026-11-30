import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes, createHash } from 'node:crypto'
import { putFile } from '../electron/put-file.ts'

/** A local server that answers with what it received: method, length
 *  header, transfer encoding, content type and the body's hash. */
function serve(status = 200): Promise<{ server: Server; url: string }> {
  return new Promise(resolve => {
    const server = createServer((req, res) => {
      const hash = createHash('sha256')
      let bytes = 0
      req.on('data', (c: Buffer) => { hash.update(c); bytes += c.length })
      req.on('end', () => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          method: req.method,
          contentLength: req.headers['content-length'] ?? null,
          transferEncoding: req.headers['transfer-encoding'] ?? null,
          contentType: req.headers['content-type'] ?? null,
          bytes,
          sha256: hash.digest('hex'),
        }))
      })
    })
    server.listen(0, '127.0.0.1', () => {
      const a = server.address()
      resolve({ server, url: `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}/upload` })
    })
  })
}

test('putFile sends the whole file in one PUT with its length, not chunked', async () => {
  // Google's resumable upload takes the bytes in one PUT with a Content-Length.
  // Electron's net.request refuses a hand-set Content-Length
  // (net::ERR_INVALID_ARGUMENT, Electron 42), which broke every Drive upload
  // in 3.0.
  const payload = randomBytes(3 * 1024 * 1024 + 77)
  const file = join(mkdtempSync(join(tmpdir(), 'lumia-put-')), 'recording.webm')
  writeFileSync(file, payload)
  const { server, url } = await serve()
  try {
    const res = await putFile(url, 'video/webm', file, payload.length)
    assert.equal(res.ok, true)
    assert.equal(res.status, 200)
    const got = JSON.parse(res.body)
    assert.equal(got.method, 'PUT')
    assert.equal(got.contentLength, String(payload.length))
    assert.equal(got.transferEncoding, null)
    assert.equal(got.contentType, 'video/webm')
    assert.equal(got.bytes, payload.length)
    assert.equal(got.sha256, createHash('sha256').update(payload).digest('hex'))
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test('putFile hands back a refusal with its status and body', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'lumia-put-')), 'capture.png')
  writeFileSync(file, Buffer.from('png'))
  const { server, url } = await serve(403)
  try {
    const res = await putFile(url, 'image/png', file, 3)
    assert.equal(res.ok, false)
    assert.equal(res.status, 403)
    assert.match(res.body, /"bytes":3/)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
