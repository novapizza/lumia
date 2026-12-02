# Lumia 3.0: what to show in the video guide

Everything a 2.6.6 user will notice in 3.0.0, screen by screen, as a checklist for recording the walkthrough. Compared against 2.6.6, the last release (2026-11-27). 2.6.6 already brought unlimited history loaded a day at a time, so that isn't listed. "Was:" says what it replaced. macOS / Windows marks platform-only items.

Suggested order: look and feel, then follow a file from capture to Dashboard to editor to upload, then Settings, the extension, and finally what moved.

## 1. Look and feel
- [ ] New design everywhere: one colour system for light and dark, flat layers, no shadows (was: glass look, gradient pills)
- [ ] New logo and app icon: a seven-blade aperture, purple to cyan (macOS on a dark tile, Windows the bare mark); new menu-bar / tray and extension icons
- [ ] Manrope everywhere and new thin-line icons
- [ ] New accent purple, the same in light and dark
- [ ] Custom themes (Settings › Appearance): accent, light base, dark base; Lumia works out the rest
- [ ] Toasts under the app bar while Lumia is open; system notifications only while it's closed to the menu bar / tray (was: system notifications every time)
- [ ] Short tooltips on icon buttons
- [ ] Keyboard: no focus ring left after a click, Esc drops focus, Tab and Enter / Space work on files
- [ ] Capture overlay and recording windows follow the theme (was: always dark)
- [ ] Stronger annotation colours
- [ ] The sign-off line at the bottom of the window

## 2. Window, app bar and menu-bar icon
- [ ] App bar on every screen replaces the sidebar and title bar: logo left; page controls, theme button and Settings right (Windows: mirrored)
- [ ] Settings gear: on-state strip while open, a click closes Settings; a dot for a new update or unseen release notes
- [ ] In the editors the gear becomes Back
- [ ] No app menu any more: updates and version in Settings › About; quit with Cmd+Q or the menu-bar Quit
- [ ] The red close button hides the window on every page, the editor included
- [ ] macOS: resize the window from its edges
- [ ] Menu-bar / tray menu: New capture or New recording (by your last kind), your picked capture actions with their hotkeys, Open Lumia, Quit
- [ ] While recording: one Stop recording in that menu
- [ ] macOS: the menu also opens over full-screen apps

## 3. Capturing
- [ ] Capture overlay: one bar under the menu bar with Image | Video and Region | Window | Screen | Scroll; tooltips explain each mode
- [ ] Selection: thin blue (image) or pink (video) frame, 18% dim, size label
- [ ] Cursors: crosshair for Region, camera for Window / Screen, video camera in Video
- [ ] Switch Image ↔ Video inside the overlay (Video shows the live screen, back to Image takes a fresh snapshot)
- [ ] macOS window capture: the window's own pixels, transparent corners, nothing in front or behind
- [ ] Floating windows can be picked; Enter never picks a mini player (macOS)
- [ ] Mission Control while the overlay is open (macOS)
- [ ] Every tool is remembered: New capture, New recording and PrintScreen replay the last one (Region, Window, Screen, All screens, Scroll; Region, Window, Screen for video)
- [ ] Scroll hotkey Ctrl+Shift+5: a browser with the extension in front goes through the extension, anything else gets the screen scroll
- [ ] New settings to show briefly: Scroll to top first, Copy to clipboard, Show Lumia window
- [ ] The source (app and window title) is saved with each capture
- [ ] New watermark: mark and "Lumia", small and fixed size, 10%, ink by background
- [ ] A failed capture shows a message and the window comes back

## 4. Recording
- [ ] Recording toolbar appears where the overlay's bar was: live dot and time, Mic, Draw, Pause / Resume, Stop (pink), Discard
- [ ] Countdown starts as you pick the area; Esc cancels it; length in Settings › General › Count down before recording (Off / 3 / 5 s; was always 3)
- [ ] Pink dashed border around the recorded area
- [ ] Drawing while recording works like the image editor: Cursor, Brush, Highlighter, Arrow, Rectangle, Ellipse, Text (new), Undo, Redo (new), Clear
- [ ] Saving / saved / failed shown in the toolbar
- [ ] Stop from the menu-bar icon

## 5. Dashboard
- [ ] No capture launcher at the top any more; the Dashboard is your files
- [ ] Filters moved into the app bar: missing files, All / Images / Videos (was All / Screenshots / Recordings), Grid / List, Select; the type filter is now remembered too (the view already was)
- [ ] Grid cards: status bar with type icon, time and source; hover shows size or length; Missing / Uploaded tags; hover buttons
- [ ] List view: actions, thumbnail, name, source, tags, length or size, file size, date and time; columns line up
- [ ] Sticky day labels; in select mode a day label selects that day
- [ ] Selecting: drag a box anywhere, Shift-click ranges like Finder, Cmd+A is back (2.6.6 removed it) and selects all of history under the filter, Delete / Backspace deletes
- [ ] Select turns into a red Delete with a count
- [ ] Cmd+click (Ctrl+click) shows the file in Finder / Explorer; hold Cmd to see the file's folder and name
- [ ] Keyboard scrolling (arrows, Page Up / Down, Home / End), then Tab into the files
- [ ] Missing files: button with a count, covers all history; washed cover and warning edge on the card
- [ ] Cloud-only files: click restores the uploaded copy, Download, Copy link
- [ ] Changes in Finder / Explorer show up live; renamed files stay linked
- [ ] One Upload button with a menu per destination; the icon becomes a link once uploaded
- [ ] Editing an image marks its upload out of date
- [ ] Coming back from the editor or Settings keeps your place

## 6. Save folder (Settings › General › Files)
- [ ] Save to: pick where images and videos go (was: always ~/Pictures/Lumia)
- [ ] "Move your files?" after a switch: Move files or Keep there
- [ ] One history per save folder; Lumia files already in a folder are added

## 7. Image editor
- [ ] Opens over the Dashboard: Back, then Background · Copy · Save · Delete · Upload in the app bar
- [ ] Floating toolbar that fades after 3 s or when you draw; narrows step by step in small windows
- [ ] Tools: Cursor, Brush (was Pen, key B), Highlighter (new, H), Arrow, Rectangle, Ellipse, Text, Blur (key U); tooltips show the key
- [ ] Stickers: a sidebar (S) with search and categories; click to place or drag onto the image; floating or pinned
- [ ] Only Cursor selects; Cmd-click for several; move, resize, restyle and delete them together; trash button on a selected shape
- [ ] Shift: straight Brush line, 15° snapping, square / round shapes
- [ ] Zoom: 100% is actual size, 10 to 300%, remembered per image
- [ ] Panning, and the Hold key to pan option
- [ ] Custom colour picker with an eyedropper
- [ ] History panel: Layers (reorder, hide, select), Edits (every undo step, click to jump back, kept with Keep edit history), Recent
- [ ] Background: gradient or solid fill, padding, shadow, ratio, alignment; baked into Copy / Save / Upload
- [ ] Every editor key can be changed in Settings › Hotkeys

## 8. Video editor
- [ ] Same frame as the image editor: Back, then Copy · Save · Delete · Upload
- [ ] Lumia's own player: click to play / pause, starts muted
- [ ] Floating trim bar: play and mute, filmstrip, handles, red playhead, time bubbles, Trim and Reset; fades while playing
- [ ] Filmstrip is there instantly, even on the first open of a new recording
- [ ] Drag the playhead: it stays under the pointer
- [ ] ← / → step one frame at the video's own rate; Shift for ten
- [ ] Video editor keys can be changed in Settings › Hotkeys

## 9. Settings
- [ ] New layout: nav on the left, grouped rows, toggles
- [ ] General: Open at login; Use PrintScreen; Count down before recording; Show Lumia window; Scroll to top first; Copy to clipboard; Open Lumia after capturing or recording (five choices); Keep edit history; Hold key to pan; Save to; Delete old files
- [ ] Appearance: Show theme button, Choose accent / light base / dark base, presets and Custom (was Light / Dark / System)
- [ ] Hotkeys: Image and Video groups, a switch per row for the menu-bar menu, Image editor and Video editor keys, click the keycaps to record
- [ ] Wallpapers: Wikimedia or Wallhaven, Show 4K only, search, Filter categories, preview with credit, Set as wallpaper on all or chosen screens, Reset wallpaper
- [ ] Uploads: Connect your account, Choose folder, Disconnect with a confirm; errors as toasts
- [ ] Release notes (new), with a dot for unseen notes
- [ ] About: version and date, Update then Restart, Auto-update Lumia (off by default), View licenses, Find log files

## 10. Browser extension (1.6.0)
- [ ] Popup as a Lumia menu in the app's theme, synced live
- [ ] Modes: Capture visible area, Capture full page, Capture part of page
- [ ] Part of page: the path bar redesigned (it was already there in 1.5.0, in another form): ↑ / ↓ out and in, ← / → to the part before / after, "2 of 5", SCROLLS tag
- [ ] Live connection status; reconnects within about 2 s of Lumia starting
- [ ] Status pill during a capture with Stop and save
- [ ] Arc: captures no longer cancelled mid-way
- [ ] Choose a browser dialog with live tab previews

## 11. Google Drive
- [ ] The pages Lumia opens in your browser (connected, failed, folder picker) look like Lumia
- [ ] Errors as toasts in Settings

## 12. Removed or moved (say where things went)
- [ ] Dashboard capture tiles: use hotkeys, the menu-bar icon or PrintScreen
- [ ] Scroll: Ctrl+Shift+5, the overlay's Scroll, or the extension
- [ ] "Include Lumia's own window": now Settings › General › Show Lumia window
- [ ] Sidebar and Wallpapers page: app bar, Settings › Wallpapers
- [ ] App menu: Check for updates and About in Settings › About; Quit with Cmd+Q or the menu bar
- [ ] System theme option gone: first launch takes the OS look, then Light / Dark
- [ ] Updates no longer install on quit by themselves; turn on Auto-update Lumia for that
- [ ] Editor: no New capture button, no empty screen, no native video controls
- [ ] Sticker is a sidebar button, not a tool; Pen is Brush (B); Blur is U
- [ ] Zoom tops out at 300%
- [ ] Extension setup help (install, Add to Chrome, outdated warning) has no place in the app right now

## Check before recording
These came up while listing and aren't confirmed:
1. Could New capture / PrintScreen replay a recording in 2.6.5, or only images?
2. Could 2.6.5 capture or record over another app's full-screen Space? 3.0 can't; if 2.6.5 could, say so.
3. What screen scroll shows during a capture now that its progress dialog is gone.
4. Wallpapers were hidden in 2.6.5 builds, so they're shown here as new.
5. The extension in the Chrome Web Store only updates when `ext-v1.6.0` is pushed; store users may not have 1.6.0 on release day.
6. Not tested yet, so maybe leave out of the video until checked: Restore from cloud, the new Google sign-in, anything Windows-specific.
