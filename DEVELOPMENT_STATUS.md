# CRABBIQ — Development Status

Last Updated: 2026-12-11

## Architecture Decision
- **Existing project state**: Empty workspace containing only `Assets/Logo.png`.
- **Environment**: Windows x64 with Node.js v26.12.1, Git, and `winget`. Flutter SDK, Visual Studio C++ Desktop workload, and Rust toolchain were not pre-installed.
- **Chosen Stack**:
  - **Windows Desktop**: Electron 33 + React 18 + Vite 6 + `sql.js` (WebAssembly SQLite) + bundled `yt-dlp.exe` (`2026.12.06`) & `ffmpeg.exe` (`9.1`). Packaged with `electron-builder` + Inno Setup 6 into `CRABBIQ-Setup-x64.exe` and `CRABBIQ-Portable-x64.zip`.
  - **Android Mobile**: Native Kotlin + Jetpack Compose (Material 3) with Gradle 8.7, `OkHttp` streaming download engine + `DownloadForegroundService`, `SQLiteOpenHelper` persistence, real `ACTION_SEND` / `ACTION_VIEW` Share-to-Download intent filters, and `youtubedl-android` (`0.17.2`) for on-device extraction & FFmpeg muxing.
  - **Branding**: Exact `Assets/Logo.png` preserved unchanged; official Google Fonts **Gabarito** (`400`–`900` TTF) bundled locally in both Windows and Android.

## Completed & Verified
- [x] Official `Assets/Logo.png` preserved and used across Windows app, `icon.ico`, tray, installer, popup, and Android mipmap/drawable resources.
- [x] Official Gabarito TTF weights (`Regular`, `Medium`, `SemiBold`, `Bold`, `ExtraBold`, `Black`, `Variable`) bundled locally in `Assets/fonts/`, `windows/public/fonts/`, and `android/app/src/main/res/font/`.
- [x] Windows UI: frameless header (`Home`, `Downloads`, `History`, `Settings`, Min/Max/Close), white `#FFFFFF` surface with `#ED1218` default accent, Light/Dark/System themes, Accent Color Picker, Home split view with sliding Download Options drawer (`Video`, `Audio`, `More`).
- [x] Windows Download Engine: HTTP/HTTPS streaming, `TokenBucket` global & per-download speed limiter, HTTP `Range` pause/resume, cancel, retry, concurrency queue, `yt-dlp` + `ffmpeg` extraction & muxing, `sql.js` SQLite persistence, SSRF private-IP blocking, path traversal & filename sanitization, atomic `.part` completion.
- [x] Windows Signature Features: background clipboard monitor with cooldown & duplicate prevention, native Windows toast notification (`Notification` with Download/Dismiss actions), dedicated Pinnable Download Popup (`alwaysOnTop` Pin/Unpin, Paste Link, Fetch), System Tray icon & full context menu, Minimize to Tray, Start with Windows.
- [x] Windows Distributions built & verified:
  - `dist/CRABBIQ-Setup-x64.exe` (Inno Setup 6 installer)
  - `dist/CRABBIQ-Portable-x64.zip` (tested launch, verified portable `./data/crabbiq.db` & `./Downloads/` creation)
- [x] Automated unit/integration tests (`windows/tests/engine.test.js`): SSRF/IP blocking, filename sanitization, path traversal protection, `sql.js` persistence across reopen, and `TokenBucket` speed limiting — all passed.
- [x] Android Application built cleanly with Gradle 8.7 (`BUILD SUCCESSFUL`):
  - `dist/CRABBIQ-android-debug.apk`
  - `dist/CRABBIQ-android-release.apk` (signed with `crabbiq-release.jks`)
  - `dist/CRABBIQ-android-release.aab` (signed)

## Untested on Live Hardware (No Android Device/Emulator Attached)
- [ ] Android APK installation and runtime UI/Share-Intent/ForegroundService execution on a physical Android device or emulator (compiled and lint-verified via Gradle `assembleDebug`, `assembleRelease`, `bundleRelease`, `lintVitalRelease`; live device testing remains to be run when an Android device/emulator is connected).
- [ ] Interactive GUI click-through of Windows installer wizard (`CRABBIQ-Setup-x64.exe`) and live `yt-dlp` video download (portable `CRABBIQ.exe` launch + `yt-dlp.exe --version` + engine tests verified).
