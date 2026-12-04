import type { WikiPageRevision } from '@remember/shared'
import { wikiClientName } from './wikiPageMeta'

export function wikiRevisionActor(revision: WikiPageRevision, t: (key: string) => string) {
  if (revision.actor === 'remember') return t('Remember')
  if (revision.actor === 'user') return t('Jij')
  const client = wikiRevisionClient(revision)
  if (client) return client
  return revision.actor === 'external' ? t('Extern gewijzigd') : t('Migratie')
}

/** The self-reported agent behind an external edit, e.g. `client:claude` becomes Claude. */
export function wikiRevisionClient(revision: WikiPageRevision) {
  return revision.actor === 'external' ? wikiClientName(revision.sourceId) : null
}
