# Gram Safe — Android TV (sideload)

Leanback launcher + WebView shell around the same browser app. **API 24+** (Android 7+) for older TVs and boxes from ~2019 onward.

## Features on TV

- **QR login** (scan with Telegram → Settings → Devices → Link Desktop Device)
- **Browse folders** with D-pad (↑↓←→, OK to open, Back to go up / leave player)
- **Stream video and audio** (service worker + bundled assets over `appassets.androidplatform.net`)

Upload, rename, delete, and untracked scan are hidden in TV mode.

## One-time setup

1. **Telegram API** — same as the web app: set `TELEGRAM_API_ID` / `TELEGRAM_API_HASH` in `src/components/TelegramMessenger/constants.js` before building.
2. **JDK 11+** and **Android SDK** (or Android Studio).

## Build APK (GitHub Actions)

Pushes to `androidtv` that touch the TV app, web sources, or this workflow start **Android TV APK**. `main` stays on the existing GitHub Pages workflow. You can also run it from the Actions tab (**Android TV APK** → Run workflow).

The debug APK is uploaded as the `telegramdrive-tv-debug` artifact (kept 14 days). Download it from the workflow run and sideload with `adb install -r`.

## Build APK locally

From the repo root (needs JDK 17 and the Android SDK on that machine):

```bash
npm ci
npm run build:android-tv    # uses PUBLIC_URL=/assets for WebView paths
cd android-tv
./gradlew assembleDebug   # or: gradle assembleDebug
```

APK: `android-tv/app/build/outputs/apk/debug/app-debug.apk`

Release (unsigned):

```bash
./gradlew assembleRelease
```

## Sideload on TV

1. Enable **Developer options** → **USB debugging** (or “Install unknown apps” for a file manager).
2. `adb connect <tv-ip>:5555` (if using network ADB).
3. `adb install -r android-tv/app/build/outputs/apk/debug/app-debug.apk`

Or copy the APK to a USB stick / send via `adb push` and open with a file manager.

## Remote

| Key | Action |
|-----|--------|
| D-pad | Move selection in folders / group list |
| OK / Center | Open folder or play media; **pause/play** while video/audio is open |
| Back | Parent folder, close player; **exit app** at drive root or on login / group pick (fresh restart) |
| Play/Pause | Toggle playback when video/audio is open |
| Menu | Log out (no confirmation dialog on TV) |

From the first row in the grid, press **↑** to focus **Logout** (top right), then **OK**. **Menu** also logs out.

## Launcher artwork

Leanback tiles use **`drawable-nodpi/gs_tv_banner.png`** (320×180) and **`gs_tv_icon.png`** — white **cloud + shield** mark on brand blue, generated from **`public/app-logo.svg`**: `python3 scripts/generate-android-tv-icons.py` (stdlib + Pillow; CI runs this before `assembleDebug`).

If the home row shows an old tile, `adb uninstall com.telegramdrive.tv.debug` once, install the latest CI APK, and confirm **1.0.13-tv** under app info (launchers cache banners).

## Refresh web bundle only

```bash
npm run build:android-tv
cd android-tv && ./gradlew assembleDebug
```

The script copies `build/` into `app/src/main/assets/` (not committed; `.gitignore` excludes generated assets).

## Troubleshooting

- **`INSTALL_FAILED_UPDATE_INCOMPATIBLE`** — Debug APKs are signed with a fixed keystore from GitHub Actions secrets. Uninstall once (`adb uninstall com.telegramdrive.tv.debug`), then install the CI artifact. Later CI builds upgrade with `adb install -r`.
- **Blank screen** — Run `npm run build:android-tv` so `assets/index.html` exists.
- **Video won’t play / no service worker** — APK **1.0.1-tv+** wires `ServiceWorkerClient` to the asset loader so `progressive-sw.js` can register. In chrome://inspect console: `navigator.serviceWorker.controller` should be non-null after launch (reload once if needed).
- **Stuck player / Back** — Force stop the app; **1.0.2-tv+** keeps the URL at `/assets/index.html?tv=1` instead of `folder/file.mkv`.
- **WASM / SQL** — WebView must serve `.wasm` with correct MIME; the asset loader handles this. Avoid opening the APK on very old WebView versions below Chrome 80.