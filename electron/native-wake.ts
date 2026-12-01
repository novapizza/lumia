// Runs a handler called from native code (a global shortcut, a tray menu
// click) and wakes Node's event loop right after it (2026-12-01, a dev's
// finding on Windows). No Electron imports: unit-tested.
//
// Such a handler runs up to its first `await`; Electron doesn't run the rest
// when the native call returns. The promise continuations (and timers set in
// the handler) wait for the next Node event: a timer, IPC, file I/O. With
// Lumia idle that took 0.5 to 4 s, so a capture hotkey showed its overlay
// that late; busy, something came within milliseconds. A message posted on a
// MessageChannel is such an event: Node delivers it from its own loop and
// runs the waiting continuations right after.
import { MessageChannel } from 'node:worker_threads'

export function runFromNative(fn: () => void): void {
  // Posted first, so a handler that throws still gets the wake-up; it's
  // delivered after the handler has returned either way.
  const { port1, port2 } = new MessageChannel()
  port1.once('message', () => port1.close()) // the channel closes itself once used
  port2.postMessage(0)
  fn()
}
