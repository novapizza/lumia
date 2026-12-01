import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatTrace } from '../electron/capture-trace.ts'

test('each mark shows its own time and the time since the hotkey', () => {
  assert.equal(
    formatTrace('region', 2127, [['start', 18], ['hide', 1924], ['grab', 1992], ['reveal', 2127]]),
    'region 2127ms · start +18 @18 · hide +1906 @1924 · grab +68 @1992 · reveal +135 @2127',
  )
})

test('marks that land out of order never show a negative step', () => {
  assert.equal(formatTrace('window', 300, [['reveal 3', 290], ['reveal 2', 280]]), 'window 300ms · reveal 3 +290 @290 · reveal 2 +0 @280')
})
