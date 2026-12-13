# Vercel Board evaluation for Neural

Research date: 2026-12-13. Documentation review, not an integration or runtime benchmark.

## Recommendation

Evaluate Board as a local task coordination layer behind Neural's existing interface. Keep the current APK protocol and working coordinator intact during the experiment. Do not adopt the managed Vercel backend for the offline demo.

## Verified capabilities

Board provides conversations, channels and tasks for people and agents. Its default service is hosted by Vercel. A local backend and custom backends are also supported; the project is Apache-2.0 licensed. The package requires Node 22.18 or later.

Source: https://github.com/vercel/board

The local backend stores messages in SQLite and attachments alongside the database. It needs a writable disk and a running Node process. Pending scheduler work is lost on restart, according to the documentation. Persistent messages therefore must not be confused with fully durable execution.

Source: https://github.com/vercel/board/blob/main/packages/board/docs/01-board/10-local.md

Tasks can wait for dependencies, be claimed, completed, failed or released. Claims expire and can be renewed. Concurrent claims have one winner. Epochs and tokens reject writes from expired claims. These protect Board state; external actions still need idempotency safeguards.

Source: https://github.com/vercel/board/blob/main/packages/board/docs/01-board/11-tasks.md

Backends can be local, Postgres or custom. Board handles routing and policy; a deployment needs an explicit authentication strategy. Local-only access is not evidence of secure LAN pairing.

Source: https://github.com/vercel/board/blob/main/packages/board/docs/01-board/01-mounting.md

## Neural today: repository evidence

- `server/index.mjs`, `onUiMessage`: persists a user message and starts a coordinator response when mentioned or when already participating in the thread.
- `systemPrompt`: reads the latest camera reports, treating reports older than 30 seconds as stale.
- `reply`: invokes Ollama for a coordinator answer.
- `/v1/reports` and `/node`: receive observations and status from phones.
- The reviewed flow does not dispatch a claimed task to an APK worker. Chat responses based on received observations are not yet distributed task execution.

## Responsibility boundary

| Board could provide | Neural must still provide |
| --- | --- |
| Task state and ownership | Device discovery and pairing |
| Claims, renewal and expiry | Capability and model inventory |
| Conversation and result history | Local inference on Android |
| Dependency tracking | Camera and microphone permissions |
| Event consumption | Resource-aware scheduling |
| Claim fencing | Coordinator election and state replication |

A shared local board still has a host. Running it on the Mac does not implement peer-to-peer coordination, coordinator failover or distributed model inference. Offline operation means devices still need a functioning local network.

## First bounded experiment

Run an isolated local Board on loopback, with its own database and no Vercel credentials. Use synthetic reports and two simulated workers before changing the APK.

1. Create one vision task, labelled with a required capability.
2. Have two workers attempt to claim it concurrently; verify one owner.
3. Post a synthetic observation as a reply and complete the task.
4. Repeat with the owner stopped; let the claim expire and another worker take over.
5. Submit a late result from the old claim; verify rejection.
6. Restart the process; inspect task persistence separately from scheduler recovery.
7. Only after those pass, design a coordinator adapter that maps existing APK requests to Board tasks. Keep the UI and APK contract unchanged for that experiment.

Acceptance: traceable task ownership, no double completion, recoverable abandoned task, no cloud requests during the warmed-up test, and explicit restart behavior. This is a proposed test plan; none of these Board runtime checks has been executed yet.

## Decision gate

Adopt only if the local task API substantially reduces our coordinator work, authentication can be integrated with device pairing, and the dependency works inside the packaged Electron runtime. Pin the exact version tested. Preserve license notices for any adopted dependency or source.

No Board dependency, third-party source, cloud service or database migration has been added by this research change.
