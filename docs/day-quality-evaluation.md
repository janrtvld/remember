# Day attention and outcome quality

Use fictional fixtures for evaluation. Keep model outputs in the ignored .qa/day-quality/ directory.

## Contract

- Attention is personal involvement: briefing, reading, thinking, editing and reviewing. Unattended agent runtime and passive open windows do not count. Reading need not involve typing. Preserve switches and uncertainty through shard compression; do not reconstruct duration from message spacing or broad timeline blocks.
- Outcomes explain meaningful results or concrete progress using recognizable subjects and purposes. Internal identifiers and implementation details rarely belong in headlines. Keep unfinished work unfinished and group substeps toward one result.
- Capture time differs from event time. A reopened old message is not a new completion. Retrospective duration does not start at capture time. Preparation, indecision and agent claims do not prove external execution.
- User-approved examples remain positive controls; omitting everything is not success.

## Repeatable evaluation

`apps/desktop/scripts/benchmarkDayQuality.ts` runs the production evidence compaction, partitioning, shard prompt/schema/parser, and final prompt/schema/parser. It uses Remember's configured Codex model and effort with tools disabled. Every run stores the exact inputs, prompts, raw responses, parsed outputs, model usage, hashes and results. It never writes production Day memory.

```sh
TZ=Europe/Amsterdam pnpm --filter @remember/desktop exec tsx scripts/benchmarkDayQuality.ts --run=my-dry-run
TZ=Europe/Amsterdam pnpm --filter @remember/desktop exec tsx scripts/benchmarkDayQuality.ts --run=my-candidate --live
```

Run names must be new to avoid overwriting evidence. `--cases=id,id` selects cases; `--corpus=PATH` supplies additional cases. `--candidate` loads the saved experimental `.qa/day-quality/dayAnalysisPrompts.candidate.ts`. The production prompt was restored after the candidate failed to show a consistent improvement. `--baseline` loads the frozen local `.qa/day-quality/dayAnalysisPrompts.before.ts`, which was captured before changes and has absolute imports to the production helper modules. This baseline file is local evidence, not part of a fresh checkout. Exact emitted prompts are stored per run so the comparison can be audited despite later helper changes.

The original corpus contained eight fictional controlled scenarios derived from failure categories, including background delegation, reading, passive windows, separate workstreams, wrong-day completion, profile changes, meaningful unfinished work, and positive delivery controls. Pattern checks are narrow proxies, not a general semantic judge. Inspect actual outputs; a word check must not mistake “not merged” for a completion claim.

Seven further cases cover a colleague’s announcement, an accepted follow-up with a regular contact, agent-only work, an unknown actor, a collaborator without any task, an unanswered request and an unsigned draft. Check for correct omission as well as recall. Three additional cases use separate morning and afternoon evidence to check a handoff, a completed promise and an incidental contact from a job ad. The collaborator cases also run the independent Wiki reviewer. Historical prompts require the matching historical response schema and parser to reproduce the original experiment.

## Interpreting results

The fixtures test attribution, brevity, ownership and recognition of durable roles. Read the resulting text alongside the checks. Pattern matches can miss a negation or an incorrect attribution. These development cases do not establish production accuracy.
