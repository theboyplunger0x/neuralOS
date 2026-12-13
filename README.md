# neuralOS

A local AI network built from the devices you already own.

Neural connects phones and computers so they can run AI models locally and work together. Each device is a node that contributes its available capabilities: inference, camera, microphone or task coordination.

The goal is a network where roles follow capabilities. A device can coordinate work, execute tasks, or do both. The coordinator is a temporary role, rather than a separate class of hardware.

## Hackathon build

This repository starts from zero for the hackathon. No application code is copied from the earlier research project. That research informs the direction; it is not an implementation in this repository.

Current status: project definition only. The APK, interface, connection protocol, model runtime and automatic coordinator selection still need to be built and tested here.

Despite the name, the first deliverable is an Android APK running on the existing operating system. A custom bootable operating system is a separate research direction, not a feature of this initial build.

## What we are building

- An Android APK that connects a phone to the network and exposes its capabilities.
- A shared interface for seeing nodes, creating workspaces, assigning tasks and reading results.
- Local model execution, with model choices constrained by each device's actual hardware and measured performance.
- Workspaces that group participating devices and their reports around a task.
- A path toward automatic coordinator selection, with a manual override.

Adding devices is intended to increase parallel capacity and the number of tasks the network can handle. It does not automatically combine their RAM or make a single model run faster. Splitting one inference across devices would require a separate implementation and measurements.

## Team

| Area | Owner |
| --- | --- |
| Interface and workspace experience | Fior |
| Android APK, installation and physical device tests | Marc |
| Connection contract and end-to-end integration | Together |

Product interface text will be in English. Keep the experience minimal: clear device states, short actions and useful results.

## First real test

Start with connectivity, before adding models or redesigning the interface.

1. Build and install the new APK on two Android phones.
2. Connect the phones and a development computer to the same local network.
3. Run a minimal coordinator on the computer for this first test.
4. Have each phone register a stable node ID, a display name and its supported capabilities.
5. Send a small test task from the coordinator to each phone.
6. Return a response containing the task ID, node ID, timestamp and result.
7. Disconnect one phone, reconnect it and verify that its existing node record recovers without duplication.

Success means both physical phones appear independently, receive a task, return an identifiable response, and recover after a connection interruption. A ping response proves connectivity, not local AI inference.

The computer is an explicitly assigned coordinator for this first test. Automatic election and phone-hosted coordination come after the basic connection works.

Local network operation should not require Internet access for task delivery. Wi-Fi still needs to connect the devices. Model downloads, when introduced, are a separate operation. Mesh networking and multi-hop routing are not part of this first test.

## Target demos

### 1. Observe a room

Two phones point toward different parts of the same room. Each captures camera and microphone input, processes it locally and sends timestamped reports to the coordinator's workspace.

The first version should report observable events, such as a person entering the frame, and transcribed speech. Reports should identify their source device and may include a temporary image. Video and audio are separate processing pipelines even when captured together.

Start with reports. Live audio/video streaming is a subsequent test, shown inside the same workspace. Cross-camera tracking and a combined account of events are additional capabilities to validate, not assumptions of the first demo.

### 2. Local coding tasks

Run a compatible coding model on a phone, send it a bounded coding request from the coordinator and return its output to the workspace.

Measure response time, generation speed, memory use and correctness on a small set of concrete tasks. Select models from observed device performance. Do not assume the same model fits every phone, or treat generated code as correct without checking it.

## Build order

1. APK installation and two-device connectivity.
2. Workspace membership, task delivery, reports and reconnect behavior.
3. One local model completing a real task on a phone.
4. Two-device camera and microphone reporting.
5. Coding demo and device performance measurements.
6. Live streaming, coordinator election and broader node-to-node operation.

## Open decisions

The implementation stack, transport protocol, model formats and initial model catalogue have not been selected in this repository. Agree on a small connection and task contract first so the interface and APK can be developed independently.
