# Workspace instructions

## Local-first product

- Remember is a standalone macOS app. Recordings, transcripts, activity, and Spaces live on the user's Mac. Spaces are long-term memory for the user and their agents; they have no accounts, invitations, or hosted sharing.
- Personal is the default Space. Additional local Spaces are optional. Preserve human edits, source references, revision checks, and data integrity when changing knowledge workflows.
- AI providers and optional integrations can make external requests. Describe those boundaries accurately; local storage does not imply fully offline AI.

## Data and authorization

- Use synthetic fixtures and isolated app profiles for development and public examples. Use a person's existing Remember data only within their explicit authorization.
- Keep recordings, transcripts, captures, credentials, private evaluation outputs, and personal machine paths out of commits, screenshots, logs, and issue reports.
- Inspect the working tree before editing and preserve unrelated changes. Publishing, deployment, and external messages require authorization for the actual action.

## Choose the smallest useful check

Exercise the behavior that changed. Start with one relevant check and stop when it answers the question.

- **Logic or storage** — run the relevant tests. Use Electron only for a native integration question.
- **Interface** — use [Remember UI](.agents/skills/remember-ui-decisions/SKILL.md) and check the affected interaction in `pnpm dev` at http://localhost:3000 with sample data.
- **Electron** — use [native verification](.agents/skills/remember-native-verification/SKILL.md). The default `pnpm qa:electron` checks the hidden app and IPC. For a specific feature, go straight to its focused check.
- **Audio** — run live capture or audible playback only when the user explicitly requests it. Keep broad `smoke` out of routine work, including UI changes to recording controls.

Run `pnpm lint` after code changes. Run `pnpm validate` before submitting a complete change. Neither command requires an Electron suite. Report what you observed and any material gap.

## Other project skills

- Use `.agents/skills/git-direct-publish/SKILL.md` for authorized commits, pushes, and Git publication. Use Git directly; GitHub API authentication is unnecessary for ordinary Git operations.
- Use `.agents/skills/consult-claude/SKILL.md` when Claude is explicitly requested as a second opinion or research collaborator.
- Use `.agents/skills/sentry-triage/SKILL.md` for authorized Sentry investigations. Keep investigation read-only unless a mutation or code change is separately requested.

See [CI and releases](docs/ci-and-releases.md) for hosted validation and signed releases.
