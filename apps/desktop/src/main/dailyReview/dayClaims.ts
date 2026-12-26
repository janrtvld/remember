import type { DayMemory, OpenTask } from '@remember/shared'
import type { AnalysisEvidenceShard } from './analysisContext'
import type { ShardAnalysis } from './analysisFormat'

export const claimKinds = ['result', 'progress', 'decision', 'commitment', 'relationship'] as const
export type DayClaim = {
  kind: (typeof claimKinds)[number]
  text: string
  quote: string
  evidenceId: string
}

function clean(value: string) {
  return value.trim().replace(/\s+/gu, ' ')
}

// Check the local speaker label even when the quote omits it or appears
// inside another person's reply. An unlabeled passage still needs model attribution.
function conflictingSpeaker(text: string, quote: string, userName: string | null) {
  const start = text.indexOf(quote)
  const passage = text.slice(Math.max(0, start - 80), start + quote.length)
  const labels = /(?:^|[.!?"“>]\s*)(\p{Lu}[\p{L}'’-]*):\s*["“]?(?:I\b|Ik\b|ik\b)/gu
  for (const match of passage.matchAll(labels)) {
    if (match.index + match[0].length <= passage.length - quote.length) continue
    const name = match[1]?.toLowerCase()
    if (!name || ['you', 'me', 'ik', 'jij', 'notes', 'slack', 'chat'].includes(name)) continue
    if (!userName?.toLowerCase().split(/\s+/u).includes(name)) return true
  }
  return false
}

// The model judges meaning. Code verifies that the passage exists in this
// permitted shard and that the source can support this kind of claim.
export function groundedClaims(
  value: unknown,
  shard: AnalysisEvidenceShard,
  userName: string | null = null
): DayClaim[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const { actor, kind, basis, evidenceId, text, quote } = item
    if (!claimKinds.includes(kind) || typeof evidenceId !== 'string' || !evidenceId) return []
    if (typeof text !== 'string' || !text.trim() || typeof quote !== 'string' || clean(quote).length < 12) return []
    const source = shard.entries.find(
      (entry) => entry.evidenceId === evidenceId && clean(entry.text).includes(clean(quote))
    )
    if (!source || source.kind === 'app-period') return []
    if (kind === 'relationship') {
      if (basis !== 'reported-role') return []
      if (
        (actor !== 'other' && actor !== 'user') ||
        source.kind === 'agent-message' ||
        source.source === 'episode-summary'
      )
        return []
    } else {
      if (basis !== 'personal-statement' && basis !== 'observed-action') return []
      if ((kind === 'commitment' || kind === 'decision') && basis !== 'personal-statement') return []
      if (actor !== 'user' || source.kind === 'transcript') return []
      if (conflictingSpeaker(clean(source.text), clean(quote), userName)) return []
      if (source.kind === 'agent-message' && (source.agentMessage?.role !== 'user' || kind !== 'decision')) return []
      if (kind !== 'commitment' && (text.length > 90 || text.trim().split(/\s+/u).length > 12)) return []
    }
    return [{ kind, evidenceId, text: text.trim(), quote: quote.trim() }]
  })
}

export function dayChoices(analyses: ShardAnalysis[], previous: DayMemory | null) {
  const claims = analyses.flatMap((analysis) => analysis.claims ?? [])
  const results = claims.filter(({ kind }) => kind === 'result' || kind === 'decision' || kind === 'progress')
  const seen = new Set<string>()
  const commitments = claims.filter(({ kind, evidenceId, quote }) => {
    if (kind !== 'commitment') return false
    const key = JSON.stringify([evidenceId, clean(quote)])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  // Only carry forward outcomes produced under the same evidence contract.
  const prior = previous?.outcomeBasis === 'personal-v1' ? previous.outcomes : []
  return {
    outcomes: [
      ...prior.map((text, index) => ({ index, text, kind: 'previous' })),
      ...results.map(({ text, kind, quote }, index) => ({ index: index + prior.length, text, kind, quote })),
    ],
    commitments: commitments.map((claim, index) => ({ ...claim, index })),
    relationships: claims.filter(({ kind }) => kind === 'relationship'),
  }
}

export type DayChoices = ReturnType<typeof dayChoices>

export function selectedOutcomes(value: unknown, choices: DayChoices) {
  if (!Array.isArray(value)) return []
  const selected = value.flatMap((index) => {
    const candidate = Number.isSafeInteger(index) ? choices.outcomes[index] : undefined
    return candidate ? [candidate.text] : []
  })
  return [...new Set(selected)].slice(0, 4)
}

export function supportedTasks(tasks: (OpenTask & { commitmentIndex?: number | null })[], choices: DayChoices) {
  const used = new Set<number>()
  return tasks.filter((task) => {
    // Existing items still receive updates under the writer's revision and identity checks.
    if (typeof task.id === 'string' && task.id.trim()) return true
    const index = task.commitmentIndex
    if (task.source?.kind !== 'task' || index == null || !Number.isSafeInteger(index) || used.has(index)) return false
    const commitment = choices.commitments[index]
    if (!commitment || commitment.evidenceId !== task.source.evidenceId) return false
    used.add(index)
    return true
  })
}
