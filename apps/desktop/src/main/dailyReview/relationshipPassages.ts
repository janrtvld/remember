import type { AnalysisEvidenceEntry } from './analysisContext'

// Retrieval hints only. These phrases never identify a person or authorize a
// write. The Wiki reviewer still needs the exact, full original source.
const relationship =
  /\b(?:my colleague|my manager|my partner|regular (?:contact|collaborator|partner)|reports to|works with|responsible for|point of contact|account manager|project lead|product owner|co-founder|my (?:sister|brother|father|mother)|mijn (?:collega|manager|partner|zus|broer|vader|moeder)|werkt (?:samen met|bij)|verantwoordelijk voor|aanspreekpunt|contactpersoon|medeoprichter|projectleider|leidinggevende)\b/iu

// Compaction drops the author and earlier lines of a thread. Rescue a few
// original passages independently of what survived the Day headline selection.
export function relationshipPassages(entries: AnalysisEvidenceEntry[], after: number) {
  const selected: { evidenceId: string; quote: string }[] = []
  const seen = new Set<string>()
  for (let i = entries.length - 1; i >= 0 && selected.length < 8; i--) {
    const source = entries[i]
    if (!source?.evidenceId || source.timestamp <= after || source.agentMessage) continue
    if (source.kind !== 'screen-context' && source.kind !== 'transcript') continue
    if (source.source === 'episode-summary' || !relationship.test(source.text)) continue
    // Keep distinct lines with the same author together. Do not truncate a
    // statement into a quote or turn a repeated screen into confirmation.
    const lines = source.text.split('\n')
    for (const [index, line] of lines.entries()) {
      if (!relationship.test(line) || line.length > 700) continue
      const key = line.trim().replace(/\s+/gu, ' ').toLowerCase()
      if (seen.has(key)) continue
      const before = lines[index - 1] ?? ''
      const quote = before.length <= 120 ? [before, line].join('\n').trim() : line.trim()
      if (!/\p{Lu}\p{Ll}{2,}/u.test(quote) || quote.length < 24) continue
      seen.add(key)
      selected.push({ evidenceId: source.evidenceId, quote })
      if (selected.length === 8) break
    }
  }
  return selected
}
