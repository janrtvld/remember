import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { relativeTime, wikiClientName, wikiEditorName } from './wikiPageMeta'

const t = (key: string) => key

describe('Wiki page metadata', () => {
  it('names the author of the current revision the way history does', () => {
    assert.equal(wikiEditorName({ actor: 'user', sourceId: 'editor' }, t), 'Jij')
    assert.equal(wikiEditorName({ actor: 'remember', sourceId: null }, t), 'Remember')
    assert.equal(wikiEditorName({ actor: 'external', sourceId: 'client:claude' }, t), 'Claude')
    assert.equal(wikiEditorName({ actor: 'external', sourceId: 'recovery://unattributed-file-change' }, t), null)
    assert.equal(wikiClientName('client:my-agent'), 'my-agent')
  })

  it('formats edits as relative time and leaves the last minute to "just now"', () => {
    const now = Date.UTC(2026, 11, 4, 12)
    assert.equal(relativeTime(now - 20_000, 'en-US', now), null)
    assert.equal(relativeTime(now - 5 * 60_000, 'en-US', now), '5 minutes ago')
    assert.equal(relativeTime(now - 26 * 60 * 60_000, 'en-US', now), 'yesterday')
    assert.equal(relativeTime(now - 5 * 60_000, 'nl-NL', now), '5 minuten geleden')
  })
})
