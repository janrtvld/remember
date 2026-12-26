---
name: remember-native-verification
description: Choose a focused check for Remember Electron IPC, restart persistence, or macOS integration.
---

# Remember native verification

Choose one check for the changed behavior. Skip Electron for renderer-only and pure logic changes.

| Question | Run from the repo root |
| --- | --- |
| Does the app start and can the preload read and write a task? | `pnpm qa:electron` |
| Does that task survive a process restart? | `pnpm qa:electron quick --restart` |
| Does a particular native flow work? | Run its [focused scenario](../../../docs/native-verification.md) directly, e.g. `pnpm qa:electron smoke --living-spaces`. |

Quick uses a hidden window and a minimal page. For another IPC call, run `pnpm qa:electron quick /absolute/check.mjs` with a [temporary assertion](../../../docs/native-verification.md#one-off-ipc-check). Keep one-off checks out of the shared runner.

Reserve bare `smoke` for explicitly requested broad regression. Run live capture, permission prompts, or audible tests such as `pnpm qa:audio` only on explicit request. Never fall back to those when a focused check fails.

Read the printed report and relevant failure logs. Keep the profile isolated and leave macOS permissions alone. State the observed result and any unverified part of the request.
