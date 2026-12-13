# Neural Desktop

A macOS application around the React interface and the local coordinator. Android stays a separate native APK.

## Included

- Collapsible sidebar, a clean conversation screen and light/dark themes.
- Assistant, shared workspace, conversations, device profiles, map coverage and detection reports.
- Overview derived from registered nodes, and Activity showing the latest report from each device.
- Existing streamed chat responses, attachments, reactions and persistent SQLite data.
- Connection dialog with the Mac's actual local addresses.

The shell uses Electron with renderer sandboxing, context isolation and Node integration disabled. UI assets and fonts are packaged locally. The APK HTTP contract and UI WebSocket protocol are unchanged.

## Run from source

Install Node 24, then install dependencies in the root, `ui/` and `server/`:

```sh
npm ci
npm --prefix ui ci
npm --prefix server ci
npm run build
npm run desktop
```

The app hosts its interface and the APK proxy on port **18777**, and starts a local coordinator on **127.0.0.1:8797** if one is not already running. **Connect devices** shows the LAN address to enter in the APK. Phones must be on the same Wi-Fi or hotspot. Registration remains a trusted-LAN prototype, without pairing authentication.

On a new standalone start, coordinator data is stored under `~/Library/Application Support/Neural Desktop/coordinator`. When running from the checkout for the first time, an existing `server/data/neuralos.db` is migrated with SQLite's backup API rather than discarded. If an existing coordinator is reused, its existing storage remains in use. Closing the window on Mac leaves the app running; Quit stops only the server processes the app itself started.

Chat uses a separately installed local Ollama service at `http://127.0.0.1:11434` and model `qwen3.5:2b` by default. Both can be overridden with `OLLAMA_URL` and `OLLAMA_MODEL`. Model weights are not bundled in the desktop application. Initial model downloads require Internet; local inference does not.

## Package for this Mac

```sh
npm run package:mac
```

Output: `output/desktop/Neural-darwin-arm64/Neural.app` (Apple Silicon). This is a local development build, without Developer ID signing or notarization. Windows and Intel Mac packages are not produced by this script.

## Checks performed

The TypeScript production build, dependency audit and packaged startup were checked. The standalone app launched its coordinator, retained local conversation data and completed a streamed chat request through the desktop proxy and Ollama. Overview, themes and the connection dialog use the same live store. Physical phone report delivery still requires phones to connect to the desktop address.
