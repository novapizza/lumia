# Open questions

The one list of everything still open in Lumia: reviews left, things built but not tested, parked work, temporary code and questions waiting on a decision. One line per item, with a pointer to where the details live. Update it when an item opens or closes, not only at a doc pass; move closed items to the bottom with their date.

Started 2026-11-25 (before that, open items were spread over STYLEGUIDE › Open, the area docs, DEV-QUESTIONS.md and Claude's memory).

## Page reviews left

Every screen, modal and page Jasper hasn't reviewed yet (inventory 2026-11-25). Reviewed so far: the browser extension's popup, status toast and Region picker (2026-11-26, in previews; see Built, not tested), the Google Drive browser pages and picker page (2026-11-26), the sticker sidebar (2026-11-26), Settings › Wallpapers (2026-11-26), Dashboard, AppBar / BottomBar, Settings, both editors (with the Background panel and History panel), toasts, the capture overlay and the recording windows, the Browser picker and PrintScreen prompt (STYLEGUIDE › Dialogs).

- **Not mounted, review when they ship**: Share dialog and the editor's workflow picker (Workflow), the Dashboard's extension setup help (removed launcher, DASHBOARD-TOP-SECTION.md).
- Drawn by the OS, text only: the menu-bar / tray menu and system notifications (their text follows STYLEGUIDE › Voice).

## Temporary code

- **Dock trace logging** (2026-11-27, kept on Jasper's decision, no fix for now): `[dock-trace]` lines in main.log (`~/Library/Logs/lumia/main.log`) for everything that can move the Dock or the app's activation on macOS: `hideDock` / `showDock` with their state, `app.dock.show()` resolving, every `app.focus` steal with its reason, the app becoming active / resigning, the main window showing / hiding, `restoreFromOverlayCancel`, focus handed back and to which app, the tray's policy switch, the two helper spawns (`electron/dock-trace.ts` and its calls in `index.ts`, `tray.ts`, `capture.ts`, `annotation.ts`, `mac-screen-snap.ts`, `mac-window-pick.ts`). Remove when the cause is settled. Why: the auto-hidden Dock slid up and stayed up (Jasper, 2026-11-27, and before).
  - **When the Dock sticks again**: note the time, then read the `[dock-trace]` lines just before it in main.log. A `showDock -> app.dock.show()` line right before points at the suspect below; none points elsewhere.
  - **Found so far**: with Open Lumia on "After a capture" a finished recording hides the Dock icon (`restoreFromOverlayCancel` → `hideDock`), and the next window show brings it back through `app.dock.show()` while Lumia is active. Electron then activates the Dock itself for a moment, its workaround for a macOS bug. In three test runs the calls fired every time and the Dock became the front app for a moment, but it did not slide up. So the path exists and is not shown to be the cause; a guess is a race in which the Dock stays the active app.
  - **Seen sticking, 2026-11-30 09:42 (dev build)**: a cancelled region overlay hid the icon (`restoreFromOverlayCancel` → `hideDock`, 09:42:23), then Open Lumia from the menu-bar icon: `main window show (dock hidden by us: true)` → `showDock -> app.dock.show() (app active: true)` → resolved (09:42:25). The Dock slid up and stayed up with Terminal in front and auto-hide on; nothing Dock-related was logged after it; a click on the menu-bar icon (another app's) collapsed it. So the suspect path is now seen to cause it. While stuck, the Dock's full-display window (layer 20) is on screen, the same one that broke the region capture (Built, not tested).
  - **Fix options, for later**: (1) bring the icon back before Lumia becomes active, not in the window's `show` handler: Electron only activates the Dock when the app is already active. To check then: Lumia's menu bar shows and its menus open after the window comes back. (2) Don't hide the icon when the window is only kept away after a capture or recording; hide it only for an explicit close to the menu bar and a start at login. That changes what shows: the Dock icon stays while the window is away, and close-and-reopen still goes through `app.dock.show()`.




## Built, not tested

- **Interface size** (2026-12-11, Settings › Appearance › Choose interface size; STYLEGUIDE › Settings › Interface size): checked in a hidden test harness on the built pages and on dev's two hosts (main window zoom, other windows at 1 after loads and reloads, traffic light and minimum size numbers, the editor's image 1:1 at 100% canvas zoom). Not yet in the running app, since a test launch would ask for screen recording. For Jasper on macOS: step through the four sizes in Settings and look at the traffic lights against the AppBar at each step (125% sits half a point off either way: y 26 rounds up from 25.5), the window growing at 125% and 150% and keeping its size going back, a region capture and a recording with drawing at 150% (overlay, toolbar, border and drawing layer at 100%), the editor at 150% (pinch zoom on the canvas and the trim bar). Windows not run: the title bar overlay at 57 / 65 / 78px.

- **Canvas pointer at full precision** (2026-12-11, `stagePointer` / `preciseClient` in `Canvas.tsx`): the image canvas takes its coordinates from the pointer event before each mouse event, so shapes land under the pointer above 100% interface size too (they were up to one CSS px off). Checked in the hidden harness with real input: rectangle and brush land within 0.002 CSS px at 100 / 110 / 125 / 150% (up to 1.3 CSS px before); at 150% right-drag still pans without drawing, Cursor's selection box still selects, and a Text click opens the box at the pointer. For Jasper: draw at 150% with the mouse, the trackpad and a pen if there's one at hand (brush, arrow, rectangle, text, the selection box, Space-drag pan), and the drawing layer during a recording.

- **Dashboard capture buttons** (2026-12-23, Settings › General › Show capture buttons, `CaptureButtons` in `Dashboard.tsx`): type-checked and built (the container query that drops the labels below 880px is in the CSS), not run in the app. To check: the strip shows and hides with the setting (on the next focus or visit), each of the 7 buttons starts its capture or recording and is remembered for New capture / PrintScreen, the window hides and comes back by Open Lumia, tooltips show the hotkeys (and follow a changed hotkey), labels drop at the 900px minimum width and at 150% interface size. Windows not run. Style (strip under the AppBar, Capture / Record captions, kind-coloured icons) is a first draft for Jasper.

## Known bugs and outside work

Everything built and waiting for a test was checked on macOS by Jasper and closed on 2026-12-02; the Windows checks were closed untested the same day. What's left isn't a test:

- **Mic turned on during the countdown is lost** (seen in the live mic bars review, 2026-11-30, older than the bars): turned on before the recorder has the mic, the button says on and nothing is recorded.
- **Thumbnails broken on the first launch after an update** (3.0.2 retail, 2026-11-30): every Dashboard card showed a broken image after Restart installed the update; a quit and relaunch fixed it. Cause not found, and nothing in main.log. Next time: note the time and whether it was the first launch after an update, and read the page over CDP before reloading. Cmd+R or a relaunch brings the thumbnails back.
- **Region capture with the Dock showing** (user report, macOS 26.3.1, 2026-11-30): fixed in 3.0.1 (`electron/mission-control.ts`). Waiting for the user's retest. Their log also showed Lumia never becoming the active app (no `did-become-active` in the 2.5 s reclaim); if Esc still fails for them, chase that next.
- **Extension release** (2026-11-27): reviewed in Arc. Waiting for a dev to push `ext-v1.6.0` or above (`extension/PUBLISHING.md`); the new `storage` permission and the web-accessible fonts go through store review.

## Parked

- **Extension origin isn't pinned** (code review, 2026-11-27): the bridge takes any `chrome-extension://` / `moz-extension://` / `safari-web-extension://` origin, so another installed extension could connect and push a capture into history. Left: pinning needs the store item's id (not in the repo) and a fixed id for the unpacked copy (a `key` in `manifest.json`, which changes the id of everyone's loaded copy and must not go into the store upload), and Firefox ids are random per install. Decide with the dev who publishes it.
- **Left from the code review** (2026-11-27): `AppSettings` is still declared three times (`electron/settings.ts`, `src/electron.d.ts`, `Settings.tsx`'s own subset); `workflow.ts` still makes ids with the `uuid` package while the rest uses `crypto.randomUUID` (dropping the package means a lockfile change); the wallpaper search and the photo download keep their own request loops (they share the user agent and the timeout now). `Canvas.tsx`, `ToolBar.tsx`, the rest of Settings / Wallpapers UI, the smaller editor panels and the body of `extension/background.js` were scanned (unused code, IPC match, listener and timer clean-up, unsafe DOM), not read line by line.

- **Files added to the save folder from outside Lumia** (Jasper, 2026-11-27): show them in the Dashboard too (any image or video put there in Finder, not only Lumia-named ones), on a folder switch and while watching the folder. Today `scanForNewFiles` (`folder-history.ts`) only adds `capture-…` / `recording-…` files. Part of it: files dragged in from an earlier save folder in Finder (after "Keep there"): when the watcher sees a new file, look its fingerprint up in the earlier folders' histories (`fileKey`, `file-relink.ts`) and move that row into the current history, so it keeps its uploads, edits and trim. (Checked 2026-11-27: the first move took only files with a history row, 45 into ~/Pictures/Test Lumia; the 50 other files and 31 Lumia files without a row stayed in ~/Pictures/Lumia.)
- **Show clicks and keypresses in recordings** (Jasper, 2026-11-27): draw a mark where the mouse clicks and show the keys pressed, as options for recordings (a hidden cursor was offered and declined).

- **Renaming files**: after the design pass, in the review of how capturing and saving work. The list view's name column then sizes from the longest name.
- **Custom theme follow-ups** (5 small ones, `.superpowers/sdd/CUSTOM-THEMES-PLAN/progress.md`):
  - the status-colour contrast test checks one hue only;
  - the drift test misses new roles and reads only the first `html.light` block;
  - near-grey accents keep a stray hue;
  - a stale comment near Appearance;
  - the darkest dark base makes the content, background and canvas fills almost black.
- **Background panel** isn't remembered per image (resets when the editor closes).
- **Full-screen apps**: capture and recording over another app's full-screen Space not supported (STYLEGUIDE › Capture and recording).
- **Window corner radius**: set by eye for macOS 27 (21.1px); read it at runtime if other versions look off.
- **Dashboard launcher removed** (DASHBOARD-TOP-SECTION.md): the extension setup help has no other UI ("Include Lumia's own window" is Settings › General › Show Lumia window since 2026-11-27).
- **Workflow**: unreleased and unlinked, low priority until it ships; its copy and engine gaps wait (STYLEGUIDE › Open › Workflow).

- **Interface size for the recording toolbar** (2026-12-11): it stays at 100% for now. Scaling it means a zoom on its window, its bounds (`TOOLBAR_W` / `TOOLBAR_H` and `TOOLBAR_BAR_INSET` in `video.ts`) times the size, and its top still lined up with the capture overlay's bar, which stays at 100%; and it needs its own dev host apart from the border and drawing layer, or those zoom with it.

## Questions for Jasper




## Questions for the devs

None open. Details and decisions in DEV-QUESTIONS.md.

## Closed

- 2026-12-02: **Built, not tested, all closed**: checked on macOS by Jasper: the exact video cut (`design/EXACT-CUT.md`), filmstrip zoom and Auto cut tuning, Auto cut reruns with pins, Lumia's window pickable with Show Lumia window on, the slow first capture after idle, live mic bars, video cuts, Google Drive (uploads, Disconnect, the folder name, the connect flow, the sign-in with PKCE), restore from cloud, the saved filmstrip and playhead drag, the + cursor after opening Lumia, the Dashboard keeping its place, the app icon, the built pages' Content-Security-Policy, frame steps by the recording's rate, the first open with a large history, the release CI `checks` job. The Windows checks for all of them (and #59, #60, #61) closed untested by Jasper. The real 30 s keyframe size check dropped: keyframes are back to 1 s.

- 2026-11-27: **Capture bars line up with the menu bar**, checked by Jasper in the app: the recording toolbar's window no longer kept under the menu bar (`enableLargerThanScreen`, it sat 4px under the overlay's bar), and both bars start at the menu bar's bottom edge (`captureBarTop`, 30px on his displays, 32px where there's no menu bar on top). Left open, not decided: a macOS menu bar set to hide itself (bars stay at 32) and Windows (32).
- 2026-11-27: **Overlay cursor turned into the arrow on two displays** (was Parked since 2026-11-26, the installed 2.6.5 too): fixed by the overlay page starting inactive (`Overlay.tsx` `isActive` false). A pooled overlay never opened since launch kept its first state, "active", and with it a cursor request of its own, so with two displays the overlay of the other screen competed for the cursor. Found through a different symptom the same day (a + over everything after Open Lumia from the menu bar); Jasper then saw the two-display case fixed too: a recording started from the menu bar of the screen without Lumia's window keeps its cursor. The debug tools in `out/debug/` are no longer needed.
- 2026-11-27: **A capture or recording that fails** ("Couldn't capture image" / "Couldn't start recording" with the reason, the window back by the Open Lumia rule; code review fix): not tested, accepted by Jasper.

- 2026-11-27: **A cancelled or failed recording save** deletes its part-written file (code review fix): not tested, accepted by Jasper.

- 2026-11-27: **Copy on a recording (macOS)** with the path handed to `osascript` as an argument (code review fix): tested in the app, works (Jasper).

- 2026-11-27: **Design audit of the app and the extension against the guide**, fixed (Jasper's rules in STYLEGUIDE › Buttons and controls): delete buttons grey at rest and plain `danger-text` under the pointer (red at rest on all of them tried and dropped the same day), except three that are red at rest: Select's trash with its badge, the armed "Confirm disconnect", the trash on a selected shape; Pin is a framed button with the on-state strip and one icon; one swatch definition (1.5px ring, `gap-1.5` row, `src/lib/swatch.ts`); single-select grids `gap-3` / `gap-2` (the Background panel's Alignment isn't one: it stays a folded segmented track); a `kind-video-hover` role for the recording's Stop, the accent's own hover step; one stacking scale (dialogs 60 / 70, toasts 80, callouts 100); the grid card on `toolbar` / `content` (the last mounted use of the old fills). Shared pieces in place of hand copies: `OnStrip`, `MessageBox`, `ICON_BUTTON_FRAME` / `ICON_LINK` / `DANGER_*` / `BARE_ICON_BUTTON`. Role values have one source with tests on the copies (`tests/extension-roles.test.ts`); the default annotation red is one constant (`shared/annotation.ts`). "Countdown" became "Count down before recording"; refused-hotkey lines stay red. Seven unused classes deleted from `index.css`. STYLEGUIDE gained the rules that were missing; ICON-BUTTONS.md and COLOR-ROLES.md match the code again. Not looked at in the running app: type-check and unit tests only.

- 2026-11-27: **Third review, of the second review's fixes**, fixed: a file that's there is never Missing (only "no such file" counts as gone; a drive without file ids or a transient error made it Missing, and Clear could drop it); Windows wallpaper scripts write UTF-8 (PowerShell and `reg` used the old console code page, so a path with an ü broke Reset), the registry fallback reads through PowerShell; the folder move reserves its new names for the whole run, doesn't count a row already in the new history as moved, and takes a half-written row out before moving files back. Left: edited / trimmed copies have no creation-time guard (made later than the capture), a same-instant name clash during a move.

- 2026-11-27: **Open Lumia after capturing or recording** (Jasper's five options; replaced the Open editor dropdown and then the row per kind the same day): whether Lumia's window comes back after the overlay. When it was open before (default: open before → back whatever happened; closed before → stays away), After a capture or recording / After a capture / After a recording (only after a success of that kind, open before or not; a cancel keeps it away), Never. After a success it comes back with the editor; kept away, it counts as closed to the menu bar. Checked in the app (Jasper).

- 2026-11-27: **Sticker "Thumbsup"** stays (Jasper): renamed to "Thumbs up", a search for "thumbsup" wouldn't find it.

- 2026-11-27: **Second code review of the work since the push** (two reviewers, files / history and wallpapers / UI / extension), fixed: PowerShell unrolling a single picked screen (Windows, one screen of several failed); Windows Reset now puts each monitor's own wallpaper back (`monitors` in `wallpaperBefore`, IDesktopWallpaper GetWallpaper / SetWallpaper) instead of one picture on all; picked screens all unplugged no longer set every screen; a late countdown start can't restart a cancelled recording; the screen picker can't hang blank; a tip on a removed clip hides; the folder move never rolls files back once the new row is stored; Follow renames ignores file id 0 (exFAT) and files made long after the capture (a reused file id); stored save folders pass the suitability check again in `isAllowedPath` (a hand-edited settings file can't open the disk); Clear missing skips files whose folder is gone (an unplugged drive) and no longer deletes a missing row's edited / trimmed copy (`forgetMissing`); one folder watcher at a time; the unused `record:save` takes a file name only. Left as is: scan thumbnails on the main process (yields every 20 files), a fresh folder read per pass when something is missing, a same-second name clash during a move.

- 2026-11-27: **Delete old files** stays per save folder (Jasper): it clears the current folder's history and files; earlier folders' files are left alone. **Open editor**: no rename; it decides by whether Lumia's window was open, wherever the capture started. The overlay frame's colour follow-up was stale: the frame is in the clip type colours (`kind-image` / `kind-video`) since 2026-11-24, not `accent-text-hover`.

- 2026-11-27: **Remember every tool** (a dev: not remembering Screen was a bug): New capture / PrintScreen replay the last tool picked, Region, Window, Screen, All screens or Scroll for images, Region, Window or Screen for recordings (`isImageMode` / `isVideoMode`, `settings.ts`); Scroll replays like the scroll hotkey. Switching Image / Video in the overlay counts as picking that tool for the other kind. Checked in the app (Jasper).

- 2026-11-27: **Window resize cursor (macOS)**: the main window is a titled window with a hidden title bar now, not `frame: false`, so it gets macOS's resize margin. Checked (Jasper).

- 2026-11-27: **Open editor** dropdown checked (Jasper). "Always after captures" opened the editor after a recording because the window was open: by design, the setting only decides for the menu bar; the label could say so ("Open editor from the menu bar"), not asked yet.

- 2026-11-27: **Settings › General: Copy to clipboard, Countdown, Show Lumia window, Save to** checked in the app (Jasper), including a recording stopped after a folder switch (its file lands in the new folder: the file is written when the recording stops). Save to on another drive and Windows left (Windows item).

- 2026-11-27: **Follow renames** (`electron/file-relink.ts`): checked in the app (Jasper): renamed images, recordings and trimmed copies stay linked. Same drive only.

- 2026-11-27: **Set as wallpaper with a Wikimedia / Wallhaven photo** (`design/WALLPAPER-SOURCES.md`): run by hand on macOS (Jasper), with the screen picker and Reset.

- 2026-11-27: **Wallpaper on some screens, and Reset** (`electron/wallpapers.ts`; were Parked › Undo wallpaper change and Wallpaper per screen), checked on macOS (Jasper): after Set as wallpaper with more than one screen, the screen picker (a card per screen with a live picture of it, picked in the accent selection ring, last pick remembered); macOS sets per screen through NSWorkspace (osascript JavaScript, NSScreenNumber = Electron's display id), keeping each screen's scaling; Reset puts back the wallpaper from before Lumia's first change (`wallpaperBefore`). Left: Windows (see Windows above): some screens through IDesktopWallpaper / PowerShell with mixed scaling, and Reset (one picture for all screens). An Aerial or dynamic wallpaper may not come back on macOS.

- 2026-11-27: **"Capture" covers images only** (Jasper): the menu bar's "New Capture" is "New capture" / "New recording" by the last kind (`tray.ts`); Settings' "Capture with PrintScreen" is "Use PrintScreen" and the Windows first-launch dialog "Use PrintScreen?". No shared verb for both.

- 2026-11-27: **Scroll hotkey goes by the app in front** (Jasper): Settings › General › Capture scroll with is gone. Ctrl+Shift+5 and the menu-bar item ask each connected browser whether its window is in front (`focus` / `focus-result`, `focusedExtensionClient` in `extension-bridge.ts`, 250ms; older extensions don't answer and get the screen scroll); a browser in front captures through the extension, anything else gets the screen scroll overlay. Checked in Arc (Jasper).

- 2026-11-27: **Allow site access in Arc**: Arc's popup can't show the permission prompt ("Could not find an active window"), so the popup opens itself in a tab (`popup.html?tab`: header and the Allow message only) and asks from there; the tab closes once allowed. Checked in Arc (Jasper).

- 2026-11-27: **Checked by Jasper:** no Dashboard flash before the editor, the editor's red button closes to the menu bar, Always open editor (off / on), menu-bar actions with Stop recording, the 12pt watermark (images and recordings). Left: a code review of the uncommitted diff before committing; the watermark in a packaged build (new `resources/watermark` extraResource).

- 2026-11-27: **Watermark on images again** (Jasper), after a day off.

- 2026-11-27: **"Second app page" after a recording**: there was only one window; the editor's red button took it back to the Dashboard and kept it open. The red button now closes the window on every page (resets to the Dashboard, then hides); `surfacedFromTray` / `fromTray` (the editor-close exception) removed. Found with temporary `[win-trace]` logging, removed.

- 2026-11-27: **Region picker** redone as a path bar (`design/REGION-PICKER.md`), tried on real pages and kept: breadcrumb with "…" folds at both ends, key hints (`Out / in`, `Previous / next`), same-size parts merged, empty layers and `pointer-events: none` skipped, the parts at the level outlined at 20%, "2 of 5". A sticky level was tried and dropped. Toolbar icon checked (Jasper). Doc pass done (STYLEGUIDE › Browser extension, Callouts, Tooltips, Colour swatches; CLAUDE.md).

- 2026-11-27: **Dashboard needed Cmd+R** to show files changed outside Lumia (Missing state, missing count): Lumia watches `~/Pictures/Lumia` and sends `history:changed` without days on any change (300ms bundle), so loaded days and the count reload (`watchCaptureFolder` in `electron/index.ts`). Checked (Jasper).

- 2026-11-26: **Extension name** stays "Lumia Scroll Capture" (Jasper, after asking the dev), although it also captures the visible area and part of a page.

- 2026-11-26: **Extension status live**, checked in Arc (Jasper): Lumia drops the browsers on quit (`before-quit` in `extension-bridge.ts`; ws 8's `server.close()` left them open until the process exited); the service worker looks for Lumia every 2 s while disconnected (the 30 s alarm alone made a started Lumia wait up to 30 s; 1 s measured ~0.5% of one core); an open popup follows the connection and the theme (`lumia-status`). After changing the extension, reload it in `arc://extensions`, or Arc keeps the old code.

- 2026-11-26: **One swatch look** (Jasper: all swatches the same, always): `src/lib/swatch.ts` (`swatchClass`, `swatchFill`) used by the image toolbar, the Background panel, the recording toolbar's drawing row and Settings › Appearance; the colour inside the border, `elevated` under the edge. The selection ring's offset now matches its ground (the toolbar's callouts and the Background panel's gradient stops had the wrong one).
- 2026-11-26: **Esc in the sticker search** closes the floating sidebar at once (Jasper; already so).
- 2026-11-26: **Callouts and tooltips use an inset ring edge** (`ring-1 ring-inset`, padding from the outer edge): Upload menu, Background panel (an overlay ring over its full-width band), the image toolbar's callouts, Settings' Custom picker, tooltips, the trim bar's time bubbles, the extension's Region picker panel. `CalloutArrow` lost `inBox`. Settings' Custom picker now sits 12px from the swatch's selection ring (it was 12px from the swatch, 9px from the ring).
- 2026-11-26: **Extension popup messages**: under the header like the app's toasts under its bar (below the rows before), 10px from the popup's sides, 6px above the rows; the title on one line, the reason may wrap. "Allow site access" / "For Lumia's hotkey and tab previews" (the title was "Allow captures from Lumia", which wrapped). Shown only while Lumia is connected (the extension can't see installed apps), under the rows (at the top it read as a blocker). The rows' text in `fg` (the menu's `fg-secondary` read as disabled); the header "Lumia Scroll Capture" ("Scroll Capture" in `fg-secondary`, a try), the connection a bare check.

- 2026-11-26: **Browser extension review** done in previews: popup as a Lumia menu, the status pill as a wait toast with Stop and save, the Region picker as a callout with a framed d-pad, copy rewritten, the app's theme synced over the connection, Manrope bundled, icons from `logo.svg` (`pnpm icons`), manifest description without em dash or "screenshots".
- 2026-11-26: **Watermark off for images** (Jasper); recordings still carry it.
- 2026-11-26: **Image doesn't remember Screen** confirmed as a rule (Jasper): only Region / Window are replayed (`isRememberedMode`).
- 2026-11-26: **Google Drive browser pages** reviewed: the OAuth result pages and `picker.html` drawn as a Lumia dialog (`electron/browser-page.ts`, app theme, Manrope), copy rewritten; Drive failures in Settings are toasts (the red line printed Google's raw `access_denied`); Settings › Uploads and every Drive flow hidden / refused in builds without the four `MAIN_VITE_GDRIVE_*` values. Dialog message boxes (PrintScreen prompt, Browser picker) centre their icon like toasts. `LUMIA_SIM_GDRIVE` sim removed.
- 2026-11-26: **Settings › Appearance › Custom colour picker**: now a callout like the rest (`CalloutArrow` on the Custom swatch, 12px gap, closes on a window resize).
- 2026-11-26: **`KEEP_TOOLBAR_SHOWN`** (image toolbar auto-hide off while checking the collapse steps) removed; the toolbar fades again.
- 2026-11-26: **Sticker panel review** done: Sticker became a toggle button (not a tool) opening a sidebar that mirrors History at the left, pointer-driven sticker drag with a ghost, smaller stickers; also the toolbar's new collapse order (Size → Palette → % → ⋯ → Tools), callouts 12px off with the shared inset triangle (`CalloutArrow.tsx`), callouts and tooltips close on resize, the Layers grip, sticker thumbnails, the Background icon (IMAGE-EDITOR.md, STYLEGUIDE).

- 2026-11-26: **Wallpapers review** done (design/WALLPAPER-SOURCES.md › After the build; STYLEGUIDE › Settings). Doc pass for the wallpaper work done (CLAUDE.md, STYLEGUIDE).

- 2026-11-26: **Wallpapers dry run** removed: Set as wallpaper really sets it in dev builds too (Jasper).

- 2026-11-25: **Wallpapers icon-only categories** tried and dropped: the band keeps icon + name.

- 2026-11-25: **Wallhaven credit** when the uploader lookup fails: "Uploaded to Wallhaven" (Jasper). Coast leaves out coast guard, Landscapes leave out cities (Wallhaven).

- 2026-11-25: **Unsplash removed**: the sources are Wikimedia Commons (default) and Wallhaven, no keys (`design/WALLPAPER-SOURCES.md`).
- 2026-11-25: **Unsplash key in releases**: not added; Wikimedia Commons is the fallback source (no key, no sign-up).

- 2026-11-25: **Retention deletes uploaded captures**: the devs keep the current behaviour (DEV-QUESTIONS.md).
- 2026-11-25: **Updates wait for the user**: the devs are fine with it, no stronger prompt (DEV-QUESTIONS.md).
- 2026-11-25: **Browser picker and PrintScreen prompt** reviewed (STYLEGUIDE › Dialogs); Settings › Review for them removed.
- 2026-11-25: **Extension captures in Arc** cancelled mid-capture: fixed (`socket-peer-app.ts`).
- 2026-11-25: **Scroll hotkey** Ctrl+Shift+5 back, with Settings › General › Capture scroll with.
- Before 2026-11-25: **tertiary colour** split up (`--color-tertiary` gone, video uses `kind-video`, errors `danger`); canvas selection colours read the roles; the custom colour input replaced by `ColorPicker`; cursor fixes outside Wallpapers done.
