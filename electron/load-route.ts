import { app, type BrowserWindow } from 'electron'
import { join } from 'path'

/** The dev server's address for every window except the main one
 *  (2026-12-11). Chromium keys page zoom by host, so on one shared
 *  `localhost` the main window's interface size zoomed the capture
 *  overlays, the recording windows and the drawing layer too (and setting
 *  them back to 1 reset the main window). `*.localhost` is loopback in
 *  Chromium and Vite allows it by default. Dev only: built pages are file://
 *  URLs, where each window keeps its own zoom. A side effect in dev:
 *  localStorage is split between the main window and these windows, so the
 *  drawing layer's custom colour (`lumia:annotation-custom-color`) is
 *  remembered apart from the editor's. */
export const DEV_SIDE_WINDOW_ORIGIN = 'http://overlays.localhost:5173'

/** Load one of the renderer's hash routes into a window: the dev server
 *  while developing, the built page otherwise. For the recording windows
 *  and the live drawing layer (video.ts and annotation.ts each had a copy). */
export function loadRoute(win: BrowserWindow, route: string): void {
  if (!app.isPackaged) {
    win.loadURL(`${DEV_SIDE_WINDOW_ORIGIN}/#${route}`)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), { hash: route })
  }
}
