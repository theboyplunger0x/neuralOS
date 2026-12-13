# APK updates

The Android app has a user-initiated **Updates** item under the device icon. This is independent of orchestrator connectivity. The update channel URL is saved separately.

Flow: **Check → Download → Install → Android confirmation**. Downloading uses a separate worker and does not stop local inference. Opening Android settings or the installer leaves the activity, so camera capture stops normally.

The update client requires a higher version code, bounded APK size, SHA-256 integrity, the same package ID and the same current signing certificate. APKs come from the channel's origin; redirects are rejected. The Android installer performs the final signature verification and asks the owner to confirm installation. The app cannot silently install itself.

The first time, Android may ask the owner to enable **Allow from this source** for Neural. Declining leaves the existing app installed. Updating in place preserves app-private models, the node ID, name and onboarding state. Uninstalling first would erase those data.

## First local test

Install `Neural-vision-0.5.0.apk` once as the initial version with update support. Serve a higher version from the Mac:

```sh
python3 tools/serve_updates.py \
  --apk output/updates/Neural-0.5.1.apk \
  --version-code 6 --version-name 0.5.1
```

The server defaults to `127.0.0.1:8788`. In the Android emulator, use:

```text
http://10.0.2.2:8788/channel.json
```

This test channel requires the Mac to remain running. Internet hosting has not been provisioned. The client can also use an HTTPS channel URL when a private host is provided.

For physical phones on a trusted LAN, use the Mac's LAN IP and explicitly bind the server with `--host 0.0.0.0 --token-file output/updates/channel-token`. The script generates a private token file when absent. Read that token yourself and put it in the channel URL as `?token=...`. The manifest carries it through to the APK request. Do not commit token files or publish channel URLs containing them. Plain HTTP LAN access is not encrypted; use HTTPS for Internet access.

## Build and signing

Both versions must use the same package ID and signing key. This prototype uses the local Android debug key, which is not committed. Keep that key for this test series; production distribution needs a managed signing key.

```sh
./gradlew :app:assembleDebug -PapkVersionCode=5 -PapkVersionName=0.5.0
# Copy the resulting APK to a stable staging path before building the next one.
./gradlew :app:assembleDebug -PapkVersionCode=6 -PapkVersionName=0.5.1
```

Do not point the server at a build artifact that will be overwritten while serving. The staged APK and the manifest version must agree.

## Validation

With the local orchestrator harness on port 8787 and the update server on port 8788 serving version code 6, run tests against a version-code-5 app:

```sh
./gradlew :app:connectedDebugAndroidTest :app:lintDebug \
  -PapkVersionCode=5 -PapkVersionName=0.5.0
```

Tests exercise the real model, model download and cancellation, node registration and reports, a newer signed APK download, rejection of modified bytes and rejection of a different download origin. They do not approve Android installation permissions or press the final system confirmation.

## Discover updates through the coordinator (0.5.5)

Registration now returns a same-origin `update_channel` URL. The APK stores it
on connect/reconnect, so the normal flow is Updates → Check → Download → Install.
The source field is behind Change source for manually hosted channels. Existing
APKs without discovery need one manual update or a saved channel first.

The coordinator serves `/v1/updates/channel.json` and `/v1/updates/neural.apk` only
with a registered node's session token. Reconnecting refreshes that URL after a
coordinator restart. The signature, package, version, size and SHA checks remain
in the Android client. Updates still require Android's installation confirmation.

Stage an APK under the coordinator data directory before advertising an update:

```sh
python3 tools/publish_apk.py --apk path/to/neural.apk \
  --directory path/to/coordinator/releases --aapt path/to/build-tools/aapt
```

The tool reads package/version from the APK, writes an immutable SHA-named file,
and publishes release.json last. No APK or token is committed. In the desktop
build, the directory is `~/Library/Application Support/Neural Board Desktop/coordinator/releases`.
Fior's coordinator needs the same code and a staged APK if phones use his server.
An update is not automatically published by a Git push.

Version 0.5.6 (code 11) exposes Updates in the onboarding header, including the
model step. Connecting with a verified model already on disk now shows Open model
instead of immediately starting native initialization. This allows updating or
sharing diagnostics before loading the detector. Older APKs that crash before
reaching their Updates entry require one in-place installation from the APK file;
changes cannot be injected into an already-installed binary remotely.
