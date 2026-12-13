# Neural

A local AI network powered by everyday devices.

Neural connects phones and computers so they can run AI models locally and collaborate. Each device is a node that contributes its available capabilities: compute, camera, microphone or task coordination.

## Vision

Devices share a common experience and can coordinate tasks, execute them, or do both. Coordination is a temporary role based on capabilities and availability, with the option to select a coordinator manually.

Workspaces bring participating devices, tasks and results together in one place.

Adding nodes can increase parallel task capacity. It does not automatically combine device memory or accelerate a single model.

## Current status

The first Android prototype connects to a local test orchestrator, downloads a verified object detector and runs it locally through a minimal camera interface. See [Android vision](docs/android-vision.md) for build instructions and test scope. A provisional registration and reporting contract is implemented. Workspaces, coordinator election, audio and live streaming are not implemented yet.

The initial deliverable is an Android APK running on the device's existing operating system. A custom bootable OS is a separate research milestone.

## Responsibilities

| Area | Owner |
| --- | --- |
| Interface and workspace experience | Fior |
| Android APK, installation and physical device tests | Marc |
| Connection contract and integration | Together |

## First test: connect two phones

1. Install the APK on two Android phones.
2. Connect both phones and a computer to the same local network.
3. Run a minimal coordinator on the computer.
4. Register each phone with a stable node ID, display name and supported capabilities.
5. Send a small test task to each phone.
6. Return a response containing the task ID, node ID, timestamp and result.
7. Disconnect and reconnect one phone to verify recovery without duplicate nodes.

Success means both physical devices receive tasks, return identifiable responses and recover from a connection interruption. This validates communication; local model inference is the next step.

The computer acts as the explicitly assigned coordinator for this test. Phone-hosted coordination and automatic election come later.

## Target demos

### Observe a space

Two phones point toward different parts of a room and capture camera and microphone input simultaneously. Each processes its inputs locally and sends timestamped reports to a shared workspace.

Reports identify the source device and describe observable events or transcribed speech. A report may include a temporary image.

Start with reports from both devices. Live audio and video streaming inside the workspace is a subsequent experiment. Camera analysis and speech transcription use separate processing pipelines.

### Local coding

A coordinator sends a bounded coding task to a phone running a compatible local model. The phone returns the generated output to the workspace.

Evaluate correctness, response time, generation speed and memory use on real hardware. Model availability should reflect measured device capabilities.

## Build sequence

1. APK installation and two-device connectivity.
2. Workspace membership, task delivery, reports and reconnect behavior.
3. One local model completing a task on a phone.
4. Two-device camera and microphone reporting.
5. Coding tasks and performance measurements.
6. Live streaming and dynamic coordination.

## Design principles

- Local inference with downloaded models.
- Minimal interface with clear actions and device states.
- English product interface.
- Hardware-aware model selection.
- Explicit task ownership and identifiable results.

Task delivery should work without Internet when devices remain connected over a local network. Model downloads are separate. Mesh networking and multi-hop routing are outside the first connectivity test.

## Next implementation decision

Agree on a small node-registration and task-response contract so the interface and APK can be developed independently. The stack, transport and initial models remain to be selected.

## Desktop application

The React interface can also run as a standalone Mac application with a local coordinator. See [Neural Desktop](desktop/README.md) for setup, packaging, model requirements and device connection addresses. The native Android APK remains separate.
