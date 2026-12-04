import type { WikiPage } from '@remember/shared'

const KNOWN_CLIENTS = new Map([
  ['claude', 'Claude'],
  ['codex', 'Codex'],
  ['cli', 'CLI'],
])

/** The self-reported agent behind `client:<name>`, as people know it: `client:claude` is Claude. */
export function wikiClientName(sourceId: string | null | undefined) {
  if (!sourceId?.startsWith('client:')) return null
  const name = sourceId.slice(7).trim()
  return name ? (KNOWN_CLIENTS.get(name.toLowerCase()) ?? name) : null
}

/** Display name for whoever wrote a page's current revision: Jij, Remember or the agent's name. */
export function wikiEditorName(updatedBy: WikiPage['updatedBy'], t: (key: string) => string): string | null {
  if (!updatedBy) return null
  if (updatedBy.actor === 'user') return t('Jij')
  if (updatedBy.actor === 'remember') return t('Remember')
  return updatedBy.actor === 'external' ? wikiClientName(updatedBy.sourceId) : null
}

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 60 * 60_000],
  ['month', 30 * 24 * 60 * 60_000],
  ['week', 7 * 24 * 60 * 60_000],
  ['day', 24 * 60 * 60_000],
  ['hour', 60 * 60_000],
  ['minute', 60_000],
]

/** "5 minutes ago" or "yesterday" in the interface language; `null` within the last minute ("just now"). */
export function relativeTime(timestamp: number, locale: string, now = Date.now()) {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const elapsed = timestamp - now
  for (const [unit, size] of UNITS) {
    if (Math.abs(elapsed) >= size) return format.format(Math.round(elapsed / size), unit)
  }
  return null
}
