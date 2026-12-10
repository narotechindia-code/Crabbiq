# CRABBIQ — All-in-One Downloader

**Developed by Narotech India**

Official Website: https://crabbiq.narotechindia.workers.dev

CRABBIQ is a modern, minimal all-in-one downloader for **Windows (x64)** and **Android**, built with the official **Gabarito** typeface and `#ED1218` accent design system.

## Features

### Windows (Electron + React + `yt-dlp` + `FFmpeg` + SQLite)
- **Full-Bleed Preview & Quality Picker**: Automatic depth-of-field blurred media preview background with vignette, plus Video/Audio/More stream selection.
- **Pinnable Quick Popup**: Always-on-top floating popup that fetches formats and downloads with a live progress bar right inside the popup.
- **Clipboard Detection & System Tray**: Background clipboard monitoring with duplicate prevention, native notifications, and full system tray controls.
- **Download Engine**: Concurrency queue, real-time token-bucket speed limiting, HTTP `Range` pause/resume, SSRF protection, and atomic `.part` file completion.
- **Distributions**: `CRABBIQ-Setup-x64.exe` (Inno Setup Installer) and `CRABBIQ-Portable-x64.zip`.

### Android (Native Kotlin + Jetpack Compose + `youtubedl-android`)
- **Share-to-Download Modal**: Translucent overlay (`ACTION_SEND` / `ACTION_VIEW`) that opens directly over your current app without switching screens.
- **Sliding-Indicator Navbar & Swipe Tabs**: Fluid `HorizontalPager` navigation across Home, Downloads, History, and Settings.
- **Background Downloads & File Playback**: `DownloadForegroundService` with real-time progress notifications and `FileProvider` playback on tap.
- **Clipboard Monitor**: Background `ClipboardManager` listener with overlay permission support.

## Releases
Download the latest Windows Installer, Windows Portable ZIP, and Android APK from [GitHub Releases](https://github.com/narotechindia-code/Crabbiq/releases/latest) or https://crabbiq.narotechindia.workers.dev.
