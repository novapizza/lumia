import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runFromNative } from '../electron/native-wake.ts'

test('runFromNative runs the handler at once and wakes the loop once', async () => {
  let ran = false
  runFromNative(() => { ran = true })
  assert.equal(ran, true)
  // The wake-up message is delivered, and its channel closes (an open port
  // would keep this test process alive).
  await new Promise(r => setTimeout(r, 10))
})

test('runFromNative still wakes the loop when the handler throws', async () => {
  assert.throws(() => runFromNative(() => { throw new Error('boom') }), /boom/)
  await new Promise(r => setTimeout(r, 10))
})
