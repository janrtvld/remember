import type { OpenTask, WorkItem } from '@remember/shared'
import type { AmbientEvidence } from './ambientTaskStore'
import { parseDayMemory } from './analysisFormat'
import { FINAL_ANALYSIS_SCHEMA, TASK_SCHEMA } from './analysisSchemas'
import { directlyAssignedSpeech } from './directlyAssignedSpeech'
import type { AnalyzedWorkItemPlan } from './workItemAnalysis'

const supportProperties = {
  evidenceQuote: { type: 'string', minLength: 12, maxLength: 600 },
  ownership: { type: 'string', enum: ['user', 'other', 'unknown'] },
}
const task = TASK_SCHEMA
const change = FINAL_ANALYSIS_SCHEMA.properties.taskChanges.items
export const AMBIENT_TASK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['proposed', 'changes', 'consideredEvidenceIds'],
  properties: {
    consideredEvidenceIds: { type: 'array', items: { type: 'string' }, maxItems: 12 },
    proposed: {
      type: 'array',
      maxItems: 5,
      items: {
        ...task,
        properties: {
          ...task.properties,
          aiSuggestion: {
            ...task.properties.aiSuggestion,
            description:
              'One optional offer sentence addressed to the user for a supported concrete deliverable, such as drafting a message for review. Never the draft itself or a claim of completed work. The human obligation remains open. Null if no useful deliverable is supported; never invent preparation or imply permission.',
          },
          ...supportProperties,
          commitmentBasis: { type: 'string', enum: ['promise', 'personal-plan', 'accepted', 'request', 'context'] },
          notify: { type: 'boolean' },
        },
        required: [...task.required, 'evidenceQuote', 'ownership', 'commitmentBasis', 'notify'],
      },
    },
    changes: {
      type: 'array',
      maxItems: 10,
      items: {
        ...change,
        properties: { ...change.properties, ...supportProperties, evidenceId: { type: 'string' } },
        required: [...change.required, 'evidenceQuote', 'ownership', 'evidenceId'],
      },
    },
  },
}

export interface AmbientTaskPlan extends AnalyzedWorkItemPlan {
  notifyTitles: string[]
  consideredEvidenceIds: string[]
}

function normalized(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

function supportsUserAction(
  value: Record<string, unknown>,
  source: AmbientEvidence | undefined,
  userName: string | null
) {
  if (!source || value.ownership !== 'user' || typeof value.evidenceQuote !== 'string') return false
  const quote = normalized(value.evidenceQuote)
  if (quote.length < 12 || !normalized(source.text).includes(quote)) return false
  if (source.kind === 'speech') {
    if (
      !userName ||
      typeof value.title !== 'string' ||
      !directlyAssignedSpeech(value.title, value.evidenceQuote, source.text, userName)
    )
      return false
  }
  return true
}

export function parseAmbientTaskPlan(
  value: unknown,
  evidence: AmbientEvidence[],
  userName: string | null,
  items: WorkItem[]
): AmbientTaskPlan {
  if (!value || typeof value !== 'object') throw new Error('agent-invalid-response')
  const output = value as { proposed?: unknown; changes?: unknown; consideredEvidenceIds?: unknown }
  if (
    !Array.isArray(output.proposed) ||
    !Array.isArray(output.changes) ||
    output.proposed.length > 5 ||
    output.changes.length > 10
  ) {
    throw new Error('agent-invalid-response')
  }
  if (
    !Array.isArray(output.consideredEvidenceIds) ||
    output.consideredEvidenceIds.some(
      (id) => typeof id !== 'string' || !evidence.some((entry) => entry.evidenceId === id)
    )
  ) {
    throw new Error('agent-invalid-response')
  }
  const consideredEvidenceIds = [...new Set(output.consideredEvidenceIds)] as string[]
  if (!consideredEvidenceIds.length) throw new Error('ambient-analysis-deferred')
  const sources = new Map(
    evidence
      .filter((entry) => consideredEvidenceIds.includes(entry.evidenceId))
      .map((entry) => [entry.evidenceId, entry])
  )
  const known = new Map(items.map((item) => [item.id, item]))
  const proposed = output.proposed.filter((candidate) => {
    if (!candidate || typeof candidate !== 'object') throw new Error('agent-invalid-response')
    const source = candidate.source as OpenTask['source'] | undefined
    const evidence = sources.get(source?.evidenceId ?? '')
    if (
      !candidate.id &&
      evidence?.kind !== 'speech' &&
      !['promise', 'personal-plan', 'accepted'].includes(candidate.commitmentBasis)
    )
      return false
    return (
      source?.kind === 'task' &&
      supportsUserAction(candidate, evidence, userName) &&
      (!candidate.id || known.get(candidate.id)?.lifecycle === 'open')
    )
  })
  const changes = output.changes.filter((candidate) => {
    if (!candidate || typeof candidate !== 'object') throw new Error('agent-invalid-response')
    return (
      known.get(candidate.id)?.lifecycle === 'open' &&
      supportsUserAction(candidate, sources.get(candidate.evidenceId), userName)
    )
  })
  const parsed = parseDayMemory(JSON.stringify({ summary: '', openTasks: proposed, taskChanges: changes }))
  if (parsed.openTasks?.length !== proposed.length || parsed.taskChanges?.length !== changes.length) {
    throw new Error('agent-invalid-response')
  }
  return {
    consideredEvidenceIds,
    proposed: parsed.openTasks ?? [],
    changes: parsed.taskChanges ?? [],
    notifyTitles: proposed.flatMap((candidate, index) =>
      candidate.notify === true && !candidate.id ? [parsed.openTasks?.[index]?.title ?? ''] : []
    ),
  }
}
