# AGENTS.md — Telegram Drive

Quick orientation for agents modifying this repo.

## What it is

A **browser-only** file manager that uses a Telegram **supergroup** as storage.
- Files = ordinary documents/videos posted in the chosen group.
- Folder tree = a JSON message in that group tagged `METADATA_STORAGE` (`metadata.json`), mapping folders → file names → message IDs.
- No backend. The React app talks to Telegram directly via MTProto (GramJS `telegram` package) with a TDLib-style compat shim for older call sites.
- Features: login (QR or phone+code), group pick, folder CRUD/move/rename, upload/download, video streaming + in-browser player (`?playmedia=` opens a lightweight player tab), thumbnails (Telegram thumbs / SQLite-in-browser via sql.js / captured frames), "untracked" scan of chat media not in folders, Dry Mode (default on: deletes update folder view first; chat message may remain).
- Public demo: GitHub Pages (`homepage` in package.json). Deploys from `main` via `.github/workflows/deploy-github-pages.yml`.

## Stack / commands

- React 19, Create React App via **CRACO** (`craco.config.js` adds Node polyfills for browser: buffer, process, crypto, stream, etc.).
- `npm ci` → `npm start` (dev, :3000) · `npm test` (Jest via craco) · `npm run build` (→ `build/`) · `npm run deploy` (gh-pages).
- Node 20+.
- CI builds with `CI=false` (legacy ESLint warnings exist; don't "fix" them all as a side effect).

## Config & secrets

- `src/components/TelegramMessenger/constants.js` exports `TELEGRAM_API_ID` / `TELEGRAM_API_HASH`. These are committed (Webogram-style public creds). Don't add new secrets to the repo; `extra/apikeys.txt` exists locally — do not copy its contents anywhere.
- Browser storage keys in use: `gramjs_string_session` (MTProto session), `telegram-selected-chat`, `telegram-selected-chat-name`, `telegram-metadata-message-id-<chatId>`, plus debug/preference keys (`tg-drive-debug-panel`, `tg-drive-no-sw-reload`, autoplay pref).

## Architecture map

Entry:
- `src/index.js` → picks `player` vs `drive` via `boot/detectAppMode.js` (`?playmedia=` present ⇒ player).
- `src/drive/DriveRoot.js` → loads `App` (Drive UI). `src/player/PlayerRoot.js` → standalone player.
- `src/App.js` → `TelegramProvider` + `AppContent`, which renders by phase from `utils/appPhase.js`:
  `connecting` → `sign_in`/`pick_group` (Auth) → `syncing` → `drive` (FileExplorer). `TelegramMessenger` is mounted hidden and does the actual Telegram wiring.

State:
- `src/context/TelegramContext.js` — global Telegram client, connection status, selected chat, file-structure-loaded flag, `clearDownloadedFiles`.
- `src/components/TelegramMessenger/TelegramMessenger.js` (~1160 lines) — chat selection, metadata load/save (search/getChatHistory for `METADATA_STORAGE`), file tree sync, upload/delete/move orchestration. Largest and most stateful file; change carefully.

Telegram layer:
- `src/mtproto/gramTelegramClient.js` — creates `TelegramClient`, saves session to localStorage, returns compat shim (`tdlibCompatShim.js`) with `send({'@type': ...})`.
- `src/mtproto/` — uploads (`uploadFileMtproto`, `uploadBatchSession`, `uploadSenderPool`, `uploadTransferScheduler`), sends (`sendDocumentMtproto`, `sendDocumentFromUrlMtproto`), downloads (`getFileChunk`, `requestFilePartMtproto`, `downloadConcurrency`, `dcBandwidthManager`), file refs (`refreshDocumentReference`, `documentRegistry`), QR/login (`qrLoginMtproto`, `gramAuth`), edits (`editDocumentMtproto`).
- `src/utils/telegramFileResolver.js` — resolves message → playable file.

Multi-tab model (important):
- Only **one Drive tab** may own the MTProto session (`session/gramLeader.js`). Other tabs (players) ask it via `session/leaderRpc.js` (`RESOLVE_MEDIA`, `PING`, …). Opening two live clients causes `AUTH_KEY_DUPLICATED`.
- Heartbeat every 4 s tells the service worker who the leader is.

Streaming:
- `public/progressive-sw.js` (~670 lines) — service worker serving byte-range responses for media URLs; talks to the leader through `utils/streamBridge.js` / `streamBridgeHost.js`.
- Auto-generated captions (Vosk, in-browser): Subtitles menu → "English (auto-generated)". `utils/autoCaptions.js` (model URL/loader), `utils/autoCaptionEngine.js` (video audio → Web Audio → recognizer), `utils/autoCaptionTimeline.js` (word times → video time), `components/VideoPlayer/useAutoCaptions.js`. Model file lives in `public/vosk/` (gitignored); fetch with `scripts/fetch-vosk-model.sh`, or override with `REACT_APP_VOSK_MODEL_URL`.
- Video UI: `components/VideoPlayer/*`, `utils/videoSubtitleTracks`, `siblingSubtitles`, `parseWebVttCues`, `videoAudioTracks`, `videoResumePosition` (saves timestamp per video), `playbackOrientation`.

Files UI:
- `components/FileExplorer/*` — grid, header, keyboard nav (`utils/explorerKeyboardNav.js`, `useExplorerKeyboardNav.js`), untracked panel (`useUntrackedFiles.js`, `utils/untrackedChatMedia.js`, `utils/chatHistoryScan.js`).
- Folder structure logic: `utils/fileStructureUtils.js` (`ROOT_FOLDER_ID = 1`, folder ids are compact ints in metadata JSON; `getMaxFolderId`, rename/sort/folder-id helpers). Sorting: `utils/finderNameSort.js`.
- URL state: `utils/explorerUrl.js` (folder path ↔ address bar), `utils/appBasePath.js` (GitHub Pages base path — don't break it).
- Thumbnails: `utils/telegramThumbsStore.js`, `thumbsDbSql.js` (sql.js with `public/sql-wasm.wasm`), `thumbnailCache.js`, `videoThumbnailResolver.js`, `posterSources.js`, `captureVideoPosterFromStream.js`.

Auth UI: `components/Auth/*` (`authFlow.js` state machine, `cards/` per step, `authCopy.js` strings).

Debug helpers (safe to ignore for features): `utils/*Debug.js`, `components/Debug/MobileReloadDebugPanel.js`, `src/dev/`.

Other directories:
- `src/for_inspiration/` — reference code, gitignored, excluded from ESLint. Don't import from it.
- `android-tv/` — Android TV wrapper assets (copy of the built web app in `app/src/main/assets`). Not part of the npm build.
- `build/` — generated output (not tracked by git; regenerate with `npm run build`).
- `tmp-folder-upload-test/` — manual test fixtures for folder upload.
- `public/` — static assets, service worker, `tdweb.js` + worker/wasm (TDLib web, legacy path).

## Tests

Jest tests live beside utils: `src/utils/*.test.js`, `src/mtproto/*.test.js`, `src/App.test.js`. Run `npm test` (non-watch: `CI=true npm test -- --watchAll=false`). Pure utils (file structure, sort, subtitles, resume position, folder upload, keyboard nav) are the easiest places to add coverage.

## Conventions

- Plain JS (no TypeScript). Functional React components + hooks. CSS is per-component `.css` next to the component.
- Keep Telegram calls inside `src/mtproto/` or the messenger/context layer; UI components should use `useTelegram()`.
- Metadata JSON is the source of truth for folders; any change to its shape must stay backward-compatible with existing `METADATA_STORAGE` messages (see `utils/metadataStorageMessage.js`, `fileStructureUtils.js`).
- Commit style: short lowercase prefixes (`navigation:`, `videoplayback:`, `UI:`, `folders:`).
- Dry Mode semantics must be preserved unless explicitly asked to change them.

## Gotchas

- Changing the streaming path touches the service worker — hard refresh / unregister SW during testing; GitHub Pages base path matters.
- Don't run two Drive tabs against the same account while testing; expect `AUTH_KEY_DUPLICATED`. `extra/common_issues.txt` has the manual reset snippet.
- README's "Run locally" says `cd trae1`; the actual folder/package name is `telegramdrive` / `trae1` in package.json — use the directory you're in.
- `src/for_inspiration/` and `telegram-tt/`, `tweb/`, `public2/` are gitignored reference material.
