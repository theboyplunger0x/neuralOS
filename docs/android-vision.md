# Android vision 0.1

A standalone Android app that runs object detection locally. No coordinator, networking, audio, recording or upload is implemented in this version. The app has no Internet permission.

## Use

Install the APK, tap **Open camera**, allow camera access and point the rear camera at a person or common objects. Detections show a label, confidence and bounding box. The status line shows object count and inference latency, not total camera latency.

Tap **Stop camera** to release the camera and clear the displayed frame. Leaving the app also stops capture. The screen stays awake only while capture is running.

The displayed camera image is the latest analyzed frame, rather than a separate full-frame-rate preview. This keeps boxes aligned and means the image refresh rate depends on inference speed. No images are saved.

EfficientDet Lite0 is bundled in the APK, so no model download or Google Play services is required on the phone. It detects its trained object categories; it does not caption arbitrary scenes or recognize emotions.

## Build

Requirements: Java 17, Android SDK platform 35 and build tools. Set `ANDROID_HOME` to your SDK, or put `sdk.dir=/your/sdk/path` in an untracked `local.properties`.

```sh
./gradlew :app:assembleDebug :app:lintDebug
```

Installable test artifact: `app/build/outputs/apk/debug/app-debug.apk`. This prototype uses the local Android debug signing key. Keep the signing identity consistent for future updates.

Native runtime ABIs: `armeabi-v7a`, `arm64-v8a`, `x86_64`. Minimum Android version: 8.0 (API 26). Packaging an ABI is not proof of measured performance on every device.

Run the actual offline model integration test on a connected Android device or emulator:

```sh
./gradlew :app:connectedDebugAndroidTest
```

The test loads the bundled model and checks for a dog with valid bounding boxes in the reference image. It does not verify physical camera quality or phone performance.

## Interface integration

`MainActivity` owns permission handling, camera lifecycle and the inference worker. `VisionView` renders analyzed images with their corresponding detections. Model initialization and inference run off the UI thread; stale camera sessions are discarded.

This app currently has no network contract. A future integration should turn detections into structured reports without changing the local capture and inference lifecycle.

## Model and fixture provenance

- Runtime: TensorFlow Lite Task Vision 0.4.4, with AndroidX CameraX 1.4.2.
- Model: TensorFlow EfficientDet Lite0 detection model with metadata, downloaded from https://storage.googleapis.com/download.tensorflow.org/models/tflite/task_library/object_detection/rpi/lite-model_efficientdet_lite0_detection_metadata_1.tflite
- Model SHA-256: `2e04c53bfeac0ac2a30c057c7e2a777594ce39baaac35a92f74fb1e8c4fc4e0b`.
- Detector documentation: https://developers.google.com/edge/litert/libraries/task_library/object_detector
- Reference image (test-only): https://developers.google.com/static/edge/litert/libraries/task_library/images/dogs.jpg, from that documentation. Google Developers content attribution and licensing: https://developers.google.com/terms/site-policies . The test fixture is not packaged in the application APK.
- TensorFlow source license: https://github.com/tensorflow/tensorflow/blob/master/LICENSE . AndroidX libraries use Apache-2.0. This project does not claim authorship of the model, runtime or third-party libraries.
