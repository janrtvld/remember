# Native verification

Use the browser (`pnpm dev`, http://localhost:3000) for renderer changes. For an Electron question, run the smallest matching scenario from the repo root. There is no prerequisite suite.

## Quick IPC check

`pnpm qa:electron` builds the current main process and preload, opens a hidden Electron window on a minimal local page, then creates and reads back a task through `window.remember`. Use `pnpm qa:electron quick --restart` to check the same task after a full process restart.

This needs macOS, the pinned Node and pnpm versions, and installed workspace dependencies. It skips Next.js, native helper builds, speech models, dictation, playback, and capture. The disposable profile starts offline with capture paused. The check covers the bridge and task storage. It cannot verify the React interface, window behavior, or hardware.

### One-off IPC check

To test a different bridge call without editing the runner, write a temporary local module and run `pnpm qa:electron quick /absolute/check.mjs`. Its default export receives the Playwright page in place of the task check. Use only trusted code you wrote or reviewed. The module runs in Node with your permissions. Throw on failure.

```js
import assert from 'node:assert/strict'

export default async function check(page) {
  await page.evaluate(() => window.remember.updateSettings({ interfaceTheme: 'dark' }))
  const settings = await page.evaluate(() => window.remember.getSettings())
  assert.equal(settings.interfaceTheme, 'dark')
}
```

## Focused app checks

Use one matching command directly. These build the native helpers and real renderer. Use an Apple Silicon Mac with Xcode 26 or newer, the macOS 26 SDK, and existing Parakeet models. The runner clones local model assets or accepts `--models /absolute/path/to/models` where supported.

| After `pnpm qa:electron` | Behavior |
| --- | --- |
| `smoke --agent-review-ui` | Agent chat and review with a deterministic provider |
| `smoke --codex-worker` | Worker approvals, cancellation and session persistence |
| `smoke --living-spaces` | Space editor, CLI/MCP, source links, revisions and restart |
| `smoke --conversation-deletion` | Delete synthetic conversations and check persistence |
| `smoke --revinote-processing` | Revinote processing and recovery |
| `smoke --ambient-tasks` | Synthetic context, Day task writer, dismissal and replay |
| `smoke --continuity` | CLI archive and task continuity |
| `widget --menu` | Widget context menu |
| `learning` | Deterministic learning, corrections and source attribution |

For a supported scenario, `--packaged-renderer` builds a static export. It does not exercise a signed installation or updater. Use `pnpm dev:desktop` for manual native development.

## Explicit requests only

- `pnpm qa:electron smoke` without a scenario runs the broad regression, including muted WAV playback, export, and multiple restarts.
- `pnpm qa:audio` plays a tone and records real inputs. `smoke --ambient-live --live` also uses real audio and a live provider. Keep these out of routine work. Check recorded samples and persistence when verifying physical capture.

## Evidence and isolation

Read the printed `report.json` under `.qa/runs/<run-id>/`. Successful quick runs keep only logs and reports. Failed runs retain their snapshots. Check the recorded assertions, final status, and any cleanup errors. For failures, inspect the logs in that directory. A fixture proves only the path exercised. Keep private data and QA artifacts out of Git.

The runner owns its app copy, profile, source snapshot and processes. Leave the installed profile and macOS permissions alone. If a long checkout path exceeds the macOS socket limit, use a short dedicated runtime, for example `REMEMBER_QA_RUNTIME_DIR=/private/tmp/remember-qa pnpm qa:electron quick`. Reports then live under that directory's `runs/`.
