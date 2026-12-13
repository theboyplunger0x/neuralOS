# neural

A local AI network powered by everyday devices.

neural connects phones and computers so they can run AI models locally and collaborate. Each device is a node that contributes its available capabilities: compute, camera, microphone or task coordination.

## This branch: desktop preview

Branch: `codex/board-desktop`. This branch consolidates the desktop shell and local task-ledger work; it supersedes `codex/desktop-shell`. This version keeps neural's visual identity and
organizes work around a workspace, conversations, members and a network map.
The header uses only the logo. Typography and navigation targets are larger,
with more spacing and stronger secondary-text contrast.

### Implemented in this version

- A new coordinator request creates a local task, claimed by neural.
- The coordinator answers using local Ollama and the latest available camera reports.
- The answer is recorded and the task becomes completed or failed.
- The conversation displays its task state.
- Task records survive reopening the local database.
- Existing Android registration, heartbeat and reporting contracts remain unchanged.

The task ledger uses `@vercel/board` 0.80.0 with its local SQLite backend.
No Vercel account or managed cloud backend is required for this flow.
Chat history still uses neural's existing database. This is an incremental
integration, not a replacement of all chat persistence.

### Run and compare

1. From the repository root, run `npm install --legacy-peer-deps`.
2. Install UI dependencies with `npm --prefix ui install`.
3. Run Ollama locally with `qwen3.5:2b` available.
4. Run `npm run package:mac`.
5. Open `output/desktop/neural preview-darwin-arm64/neural preview.app`.
6. Start a conversation and send a request. Its state should move from working
   to completed, or failed if inference fails.

This preview uses UI port 18778, coordinator port 8798 and separate application
data under `Neural Board Desktop`. The previous desktop app remains separate.
Phones testing this instance must connect to the Mac's LAN address on port 18778.
Devices need the same local network; initial package and model downloads need
internet. The APK itself has not been changed by this branch.

### Verified and pending

Validated: UI production build, packaged Mac chat with local Ollama, task
completion visible in the UI/API, persisted results and failures after reopening
the database, exclusive concurrent claims and rejection of a released owner's
late completion. Dependency audit: zero reported vulnerabilities at validation.
Run `node --test server/board.test.mjs` for the task checks.

Pending: task dispatch to Android workers, resource-based assignment, coordinator
election, replication and automatic resumption of interrupted inference. The
current coordinator claims its own tasks. A persisted task does not mean an
interrupted model call resumes automatically. This version has not been validated
with physical phones against the new task ledger.

The coordinator is intended for a trusted local network. No generic task-ledger
write API is exposed. The read-only UI endpoint returns the latest 50 tasks.

Technical implementation: [Desktop notes](desktop/README.md).
Upstream dependency and license: [Vercel Board, Apache-2.0](https://github.com/vercel/board).

The sections below describe the broader product vision and target experiments;
they are not a claim that every planned capability is implemented.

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

The registration and reporting contract is implemented. Next, define task delivery, acknowledgement and results for Android workers, then connect that contract to the local task ledger. Coordinator election remains a separate milestone.

## Desktop application

The React interface can also run as a standalone Mac application with a local coordinator. See [neural desktop](desktop/README.md) for setup, packaging, model requirements and device connection addresses. The native Android APK remains separate.
