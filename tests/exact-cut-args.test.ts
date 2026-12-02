import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractVideoArgs, headAudioArgs, headMuxArgs, tailArgs, joinArgs, EXTRACT_REACH_MS } from '../electron/exact-cut-args.ts'

test('extractVideoArgs: video only from the keyframe before S, source timestamps kept', () => {
  assert.deepEqual(extractVideoArgs('/v/src.webm', '/v/.x.src0.webm', 4200, 8200), [
    // -to, not -t: with -copyts an output -t counts from 0 and keeps nothing (found on the real file)
    '-y', '-ss', '4.200', '-i', '/v/src.webm', '-to', '8.200', '-map', '0:v', '-c', 'copy',
    '-copyts', '-avoid_negative_ts', 'disabled', '-f', 'webm', '/v/.x.src0.webm',
  ])
  assert.ok(EXTRACT_REACH_MS >= 2000) // the longest keyframe gap seen is 1.7 s
})

test('headAudioArgs: the audio from S to K exactly (seek to P, cut on the output side)', () => {
  assert.deepEqual(headAudioArgs('/v/src.webm', '/v/.a.webm', 4180, 4200, 4709), [
    '-y', '-ss', '4.180', '-i', '/v/src.webm', '-ss', '0.020', '-t', '0.509', '-map', '0:a?', '-vn', '-c', 'copy',
    '-f', 'webm', '/v/.a.webm',
  ])
})

test('headMuxArgs: the head video with its audio at their own times, or alone when the clip has none', () => {
  // -copyts: without it the mux moved the audio's first packet (31 ms in) to 0,
  // so a head's sound ran up to one 60 ms Opus packet ahead (code review, 2026-12-02).
  assert.deepEqual(headMuxArgs('/v/.hv.webm', '/v/.a.webm', '/v/.h.webm'), [
    '-y', '-i', '/v/.hv.webm', '-i', '/v/.a.webm', '-map', '0:v', '-map', '1:a?', '-c', 'copy', '-copyts', '-f', 'webm', '/v/.h.webm',
  ])
  assert.deepEqual(headMuxArgs('/v/.hv.webm', null, '/v/.h.webm'), [
    '-y', '-i', '/v/.hv.webm', '-map', '0:v', '-c', 'copy', '-copyts', '-f', 'webm', '/v/.h.webm',
  ])
})

test('tailArgs: K to E copied, from the keyframe itself', () => {
  assert.deepEqual(tailArgs('/v/src.webm', '/v/.t.webm', 4709, 9950), [
    '-y', '-ss', '4.709', '-i', '/v/src.webm', '-t', '5.241', '-map', '0', '-c', 'copy',
    '-avoid_negative_ts', 'make_zero', '-f', 'webm', '/v/.t.webm',
  ])
})

test('joinArgs: the concat demuxer, copied, without progress lines (they pushed timestamp warnings out of the kept log)', () => {
  assert.deepEqual(joinArgs('/v/.list.txt', '/v/.join.webm'), [
    '-y', '-nostats', '-f', 'concat', '-safe', '0', '-i', '/v/.list.txt', '-map', '0', '-c', 'copy', '-f', 'webm', '/v/.join.webm',
  ])
})
