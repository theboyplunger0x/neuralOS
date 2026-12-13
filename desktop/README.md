# neural desktop

A macOS application around the React interface and the local coordinator. Android stays a separate native APK.

## Included

- Collapsible sidebar, a clean conversation screen and light/dark themes.
- Shared workspace, conversations, member profiles, map coverage and detection reports.
- Network overview derived from registered nodes; latest detections live in each device profile.
- Existing streamed chat responses, attachments, reactions and persistent SQLite data.
- Connection dialog with the Mac's actual local addresses.
- Merged with `interface` (docs/specs.md §11): watches ("avisame cuando veas una mochila"), visible neural ⇄ node
  orchestration in each thread, live alerts (toast + badge), per-thread context, editable titles, "No signal" nodes.
- **Network overview → Local AI harness**: model and Ollama status/latency, nodes with their latest reports,
  watches, SQLite event count and the latest Board tasks (`GET /v1/harness`, `GET /v1/board/tasks`).

The shell uses Electron with renderer sandboxing, context isolation and Node integration disabled. UI assets and fonts are packaged locally. The APK HTTP contract and UI WebSocket protocol are unchanged.

## Run from source

Install Node 24, then install dependencies in the root, `ui/` and `server/`:

```sh
npm ci --legacy-peer-deps
npm --prefix ui ci
npm --prefix server ci
npm run build
npm run desktop
```

The app hosts its interface and the APK proxy on port **18778**, and starts a local coordinator on **127.0.0.1:8798** if one is not already running. **Connect devices** shows the LAN address to enter in the APK. Phones must be on the same Wi-Fi or hotspot. Registration remains a trusted-LAN prototype, without pairing authentication.

On a new standalone start, coordinator data is stored under `~/Library/Application Support/Neural Board Desktop/coordinator`. When running from the checkout for the first time, an existing `server/data/neuralos.db` is migrated with SQLite's backup API rather than discarded. If an existing coordinator is reused, its existing storage remains in use. Closing the window on Mac leaves the app running; Quit stops only the server processes the app itself started.

Chat uses a separately installed local Ollama service at `http://127.0.0.1:11434` and model `qwen3.5:2b` by default. Both can be overridden with `OLLAMA_URL` and `OLLAMA_MODEL`. Model weights are not bundled in the desktop application. Initial model downloads require Internet; local inference does not.

## Package for this Mac

```sh
npm run package:mac
```

Output: `output/desktop/neural preview-darwin-arm64/neural preview.app` (Apple Silicon). This is a local development build, without Developer ID signing or notarization. Windows and Intel Mac packages are not produced by this script.

## Checks performed

The TypeScript production build, dependency audit and packaged startup were checked. The standalone app launched its coordinator, retained local conversation data and completed a streamed chat request through the desktop proxy and Ollama. Overview, themes and the connection dialog use the same live store. Physical phone report delivery still requires phones to connect to the desktop address.

## Board desktop experiment

Branch `codex/board-desktop` builds `neural preview.app` with its own bundle ID,
`Neural Board Desktop` application data, UI port 18778 and coordinator port 8798.
The previous neural desktop app and its data remain separate.

The app uses pinned `@vercel/board` 0.80.0 with `backend-local` behind the existing
coordinator, not the Vercel hosted backend. Each coordinator request creates a
Board task, claims it for the neural profile, stores its answer as a Board reply,
and completes or fails the task. SQLite is under the coordinator data directory's
`board/`. Existing chat history and APK reports retain their original protocol
and storage; Board is the task ledger, not a replacement for every chat table.

`GET /v1/board/tasks` exposes the latest 50 task summaries to the local UI.
No generic Board write API or inspector is mounted. The coordinator's trusted-LAN
access model still applies; do not expose it to the public internet.

This version executes tasks on the coordinator. It does not yet dispatch claimed
tasks to Android, elect a coordinator, or automatically resume interrupted model
calls after restart. Claims expire after five minutes; a recovery worker remains
future work. Active calls have a shorter inference timeout.

Install dependencies from the repository root with `npm install --legacy-peer-deps`
and build with `npm run package:mac`. An override updates the transitive
`@vercel/cli-config` Zod dependency to 4.6.6; the dependency audit is clean.
Run `node --test server/board.test.mjs` for persistence, failure recording,
concurrent claim and stale-owner checks. The packaged app was also tested by
sending a chat request and verifying its completed task through the UI and API.

Typography: body 15px, message text 16px, larger navigation targets, a wider
sidebar/content column and stronger contrast for secondary labels.

Board is Apache-2.0 licensed: https://github.com/vercel/board

## Local member profiles

The desktop asks for the local operator's name and avatar color on first use.
The profile is stored beside the coordinator database in `profile.json`, and can
be changed through **Your profile** or **Edit profile**. New messages and reactions
use `local-user` rather than a sample person's identity. This is one local operator
profile per coordinator, not multi-user accounts or authentication.

Members includes the configured person, the running coordinator, and registered
devices. The coordinator queries Ollama `/api/ps` at startup, after warm-up, and
every 15 seconds. Its profile shows the configured model and whether it is loaded,
not loaded, or unavailable. An available coordinator process does not imply that
its model is loaded. No sample human or greeting thread is seeded.

### Coordinator model selection

Open the coordinator member profile to select a model from Ollama's installed
catalog. Refresh reads `/api/tags`; selection validates that the name is installed,
persists it in `model.json`, and warms the chosen model locally. The saved choice
is reused at restart. No model download is triggered by this selector. Switching
is blocked while a coordinator task or model warm-up is in progress. Existing
local model files are left untouched. Runtime model failures remain visible.
