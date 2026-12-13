# Android vision 0.4

A minimal vision node with a one-time onboarding: **Name your device → Connect → Download model**. Setup pages use short slide transitions. The daily-use screen is separate and has no step counter. System animation preferences are respected.

## Use

Choose a device name, then enter the orchestrator base URL and tap **Connect**. The app only advances after a valid registration response. On the next screen, tap **Download model**. A percentage bar tracks the actual download, and size plus SHA-256 are checked before atomic installation in private storage. The final page opens the device home screen, where Camera is the only enabled capability. Reopening the app goes directly to this screen, loads the verified local model and attempts reconnection without repeating setup. Local detection can be used while the orchestrator is offline. If the model file is missing, the download screen reappears. Device name and orchestrator address can be edited from the device icon.

The Camera row on the device home screen has an enable toggle and a separate **View** action. The toggle starts or stops capture and detection without opening the preview. **View** opens the camera interface without changing capture state. Returning home keeps capture and reports running. The preview has its own start/stop control synchronized with the home toggle. Leaving the app stops capture. This is not video streaming or background capture. Allow camera access when prompted. Leaving the app stops capture and clears the frame. The screen stays awake while capture runs. No microphone, video recording or image upload is implemented.

The image is the latest analyzed frame, so its refresh rate depends on inference speed. Boxes correspond to that exact image. The status line shows inference latency, not total camera latency.

EfficientDet Lite0 detects its trained object classes. It does not caption arbitrary scenes or recognize emotions. The first model download requires Internet; subsequent inference is local.

## Temporary connection harness

The APK is the deliverable. `tools/orchestrator.py` is a small test harness, not a finished orchestration product or UI.

```sh
python3 tools/orchestrator.py
```

Use `http://10.0.2.2:8787` from the Android emulator (prefilled only on emulator hardware). The server defaults to loopback. For physical devices on a trusted LAN, explicitly bind with `--host 0.0.0.0` and enter the computer's LAN address in the APK.

The harness accepts registration and heartbeats, and prints structured detection reports to the terminal. It keeps at most 200 reports in memory; nothing is written to disk. Registration has no pairing authentication, and HTTP is unencrypted. This is a trusted-network prototype and must not be exposed to the Internet.

## App updates

Use **Device settings → Updates**. See [APK updates](android-updates.md) for the private local test channel, signing and installation flow.

## Build

Requirements: Java 17, Android SDK platform 35 and build tools. Set `ANDROID_HOME` to your SDK, or put `sdk.dir=/your/sdk/path` in an untracked `local.properties`.

```sh
./gradlew :app:assembleDebug :app:lintDebug
```

Installable test artifact: `app/build/outputs/apk/debug/app-debug.apk`. This prototype uses the local Android debug signing key. Keep the signing identity consistent for future updates.

Native runtime ABIs: `armeabi-v7a`, `arm64-v8a`, `x86_64`. Minimum Android version: 8.0 (API 26). Packaging an ABI is not proof of measured performance on every device.

With the harness running on port 8787, run the model, download and connection tests on the Android emulator:

```sh
./gradlew :app:connectedDebugAndroidTest
```

Tests check a dog detection using a test-only model fixture, real download verification and initialization, cancellation cleanup, registration, heartbeat and report delivery. They do not verify physical camera quality or phone performance. The fixture model and reference image are only in the test APK.

## Interface integration

`MainActivity` owns permission handling, camera lifecycle and the inference worker. `VisionView` renders analyzed images with their corresponding detections. Model initialization and inference run off the UI thread; stale camera sessions are discarded.

`CoordinatorClient` implements the provisional HTTP contract below. A future interface can implement this contract without changing the camera pipeline.

| Endpoint | Request | Response |
| --- | --- | --- |
| `POST /v1/nodes/register` | `node_id`, `name`, `capabilities: ["object_detection"]` | `node_id`, `session_token`, `orchestrator` |
| `POST /v1/nodes/heartbeat` | `node_id`, `observing` | `ok: true` |
| `POST /v1/reports` | `node_id`, `timestamp_ms`, `inference_ms`, image dimensions, `objects` | `ok: true` |

Heartbeat and report requests use `Authorization: Bearer <session_token>`. Each object has `label`, `confidence` and `box: [left, top, right, bottom]` in analyzed-image pixels. Reports are capped at approximately one per second, with no queued backlog. Heartbeats re-register after a failed connection. Camera inference continues locally if the connection drops.

## Model and fixture provenance

- Runtime: TensorFlow Lite Task Vision 0.4.4, with AndroidX CameraX 1.4.2.
- Model: TensorFlow EfficientDet Lite0 detection model with metadata, downloaded from https://storage.googleapis.com/download.tensorflow.org/models/tflite/task_library/object_detection/rpi/lite-model_efficientdet_lite0_detection_metadata_1.tflite
- Model SHA-256: `2e04c53bfeac0ac2a30c057c7e2a777594ce39baaac35a92f74fb1e8c4fc4e0b`.
- Detector documentation: https://developers.google.com/edge/litert/libraries/task_library/object_detector
- Reference image (test-only): https://developers.google.com/static/edge/litert/libraries/task_library/images/dogs.jpg, from that documentation. Google Developers content attribution and licensing: https://developers.google.com/terms/site-policies . The test fixture is not packaged in the application APK.
- TensorFlow source license: https://github.com/tensorflow/tensorflow/blob/master/LICENSE . AndroidX libraries use Apache-2.0. This project does not claim authorship of the model, runtime or third-party libraries.

## A02 model-opening diagnostics

Version 0.5.3 (code 8) adds an on-device diagnostic report accessible from model
setup or Device settings. It records interrupted initialization before entering
the native detector; on the next launch it avoids automatically repeating that
initialization and offers the report. Android 11+ exit history can identify Java
crashes, native crashes and low-memory termination where Android recorded them.
Older Android versions still report ABI, heap and available memory. Caught model
initialization errors, including Java out-of-memory errors, are recorded locally.
The owner explicitly chooses Share; no diagnostic upload happens automatically.

This is a diagnostic build, not a confirmed fix for the A02 crash. Build and lint
passed; reproducing the physical A02 failure and reading its report remain pending.
Install over the existing same-signature APK to retain its downloaded model and
node identity. If the installed APK uses another signing key, do not uninstall it
to force this update; first arrange a build signed by that key.

## Temporary report captures (0.5.4 / code 9)

New APK reports optionally include `capture: { jpeg: "<base64>" }` from the exact
frame used for detection, even when the camera view is not open. JPEGs are at most
480 pixels on the longest side and 40 KiB; an oversized frame is retried at 320
pixels. A report can omit its image if encoding fails. Reporting remains bounded
to approximately once per second, with one pending report and no frame backlog.
This is report evidence, not live streaming.

The coordinator validates the JPEG and keeps the latest frame per device in RAM.
When a camera answers a question, or its report triggers an alert, that exact
report's image is attached to its message with the device name and timestamp.
Reports older than 10 seconds cannot supply a new attachment. Selected images
expire after 10 minutes, are capped at 128, and disappear on coordinator restart.
Only attachment metadata is persisted; images do not enter SQLite or event logs.
The UI shows an unavailable/expired state when an image is no longer accessible.
Older APKs remain compatible but cannot provide captures.

Both the APK and the coordinator/UI must be updated, including Fior's coordinator
if the phones are connected there. The A02 native initialization crash is still
under investigation; adding report captures does not fix that separate issue.

Validation: capture encoding and decoding on an Android emulator; coordinator
HTTP/WebSocket flow from authenticated report to a question's camera response and
an alert attachment; freshness/expiry/malformed input tests; UI build and APK lint.
The small server JPEG test fixture is derived from the existing Google dogs.jpg
fixture cited above. Physical-phone report delivery remains to be tested.

## A02 CPU compatibility candidate (0.5.5 / code 10)

The A02 report confirmed Android 11, a 32-bit process, and native signal 11 during
Task Vision initialization. It did not establish that the hardware cannot run the
model. On 32-bit processes this candidate bypasses Task Vision JNI initialization
and uses the LiteRT 1.4.2 Interpreter directly, with one CPU thread and XNNPACK,
NNAPI and GPU delegates disabled. The pinned EfficientDet Lite0 UINT8 input,
output order and bundled COCO label map are preserved. The label list is derived
from that model's associated labelmap.txt, not an independently trained detector.
64-bit devices retain their existing Task Vision detector path.

The legacy tensorflow-lite-api artifact is excluded because LiteRT supplies the
same org.tensorflow.lite Java API. Both Task and direct CPU paths were checked
with the real model and dog fixture on the ARM64 Android emulator, including
three consecutive CPU inferences. This does not validate physical ARMv7 execution;
the A02 must still be tested. The diagnostic report now names the chosen runtime.
Captures and automatic update-source discovery are retained in this candidate.
