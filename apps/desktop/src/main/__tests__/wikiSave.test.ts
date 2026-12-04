import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it } from 'node:test'
import type { WikiPage, WikiSpace } from '@remember/shared'
import {
  createKnowledgePageAt,
  getKnowledgePageHistoryAt,
  initializeKnowledgeStore,
  listKnowledgePagesAt,
  moveKnowledgePageAt,
  saveKnowledgePageAt,
} from '../dailyReview/knowledgeStore'
import { createWikiCliRequestHandler } from '../wikiCliProtocol'
import { closeWikiHistoryStore } from '../wikiHistoryStore'

type Saved = { status: string; page: WikiPage; proposal?: unknown }

it('agents create, patch and retitle pages without ever overwriting a newer edit', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'wiki-save-'))
  const directory = join(profile, 'daily-review/wiki')
  initializeKnowledgeStore(profile)
  const space = { id: 'personal', maintenanceMode: 'auto' } as WikiSpace
  const proposals: unknown[] = []
  const handle = createWikiCliRequestHandler({
    getSpaces: () => [space],
    listPages: async () => listKnowledgePagesAt(directory),
    createPage: async (input) => createKnowledgePageAt(directory, input),
    savePage: async (input) => saveKnowledgePageAt(directory, input),
    deletePage: async () => [],
    movePage: async (input) => ({
      spaceId: input.spaceId,
      slug: moveKnowledgePageAt(directory, directory, input.slug, (input.parentSlug ?? input.category) as string).slug,
    }),
    proposePage: async (input) => {
      proposals.push(input)
      return { status: 'pending' }
    },
  })
  const save = async (request: Record<string, unknown>) => {
    const response = await handle({
      id: 'save',
      action: 'wiki.save',
      spaceId: 'personal',
      client: 'claude',
      ...request,
    })
    return response
  }
  const saved = (response: Awaited<ReturnType<typeof save>>) =>
    response.ok ? (response.result as Saved) : assert.fail(response.error)

  try {
    const spec = saved(
      await save({ title: 'Offline sync', category: 'projects', content: '## Problem\n\nEdits are lost.' })
    )
    assert.equal(spec.status, 'created')
    assert.equal(spec.page.slug, 'projects/offline-sync')
    const child = saved(await save({ title: 'Conflict cases', parentSlug: spec.page.slug, content: 'Two writers.' }))
    assert.equal(child.page.slug, 'projects/offline-sync/conflict-cases')
    assert.equal(getKnowledgePageHistoryAt(directory, spec.page.slug).revisions[0].sourceId, 'client:claude')

    const patched = saved(
      await save({
        slug: spec.page.slug,
        expectedRevision: spec.page.revision,
        summary: 'Added decisions',
        patch: [
          { op: 'replace', old_string: 'Edits are lost.', new_string: 'Unsaved edits are lost offline.' },
          { op: 'append', text: '\n\n## Decisions\n\n- Save drafts locally\n- Check the revision before merging' },
          { op: 'insert_after', anchor: '- Save drafts locally', text: '\n- Show an offline state' },
        ],
      })
    )
    assert.equal(patched.status, 'updated')
    assert.match(
      patched.page.content,
      /Unsaved edits are lost offline\.[\s\S]*- Save drafts locally\n- Show an offline state\n- Check/
    )
    assert.equal(getKnowledgePageHistoryAt(directory, spec.page.slug).revisions[0].summary, 'Added decisions')

    const ambiguous = await save({
      slug: spec.page.slug,
      expectedRevision: patched.page.revision,
      patch: [
        { op: 'append', text: '\n\nThis line must not appear.' },
        { op: 'replace', old_string: '- ', new_string: '* ' },
      ],
    })
    assert(!ambiguous.ok)
    assert.match(ambiguous.error, /^patch-target-not-unique: Nothing was saved\. Edit 2 \(replace\)/)
    assert.match(ambiguous.error, /matches 3 places:\n1\. "[^"]*«- »/)
    const afterFailure = listKnowledgePagesAt(directory).find((page) => page.slug === spec.page.slug)
    assert.equal(afterFailure?.revision, patched.page.revision)
    assert(!afterFailure?.content.includes('must not appear'))

    const human = saveKnowledgePageAt(directory, {
      spaceId: 'personal',
      slug: spec.page.slug,
      title: 'Offline sync',
      content: `${patched.page.content}\n\nA newer edit from the person.`,
      expectedRevision: patched.page.revision,
    }).find((page) => page.slug === spec.page.slug)
    const stale = await save({
      slug: spec.page.slug,
      expectedRevision: patched.page.revision,
      content: 'Rewritten from a stale copy.',
    })
    assert(!stale.ok)
    assert.match(stale.error, new RegExp(`^wiki-page-conflict: .*it is now at ${human?.revision}`))
    assert(
      listKnowledgePagesAt(directory)
        .find((page) => page.slug === spec.page.slug)
        ?.content.includes('A newer edit')
    )

    const retitled = saved(
      await save({ slug: spec.page.slug, expectedRevision: human?.revision, title: 'Offline sync spec' })
    )
    assert.equal(retitled.page.title, 'Offline sync spec')
    assert(retitled.page.content.includes('A newer edit'))
    assert.equal(
      saved(await save({ slug: spec.page.slug, expectedRevision: retitled.page.revision, title: 'Offline sync spec' }))
        .status,
      'unchanged'
    )

    const missingRevision = await save({ slug: spec.page.slug, content: 'x' })
    assert(!missingRevision.ok && missingRevision.error.startsWith('wiki-revision-required'))
    const noCategory = await save({ title: 'Loose page' })
    assert(!noCategory.ok && noCategory.error.startsWith('wiki-category-required'))

    const moved = saved(
      await save({
        slug: child.page.slug,
        expectedRevision: listKnowledgePagesAt(directory).find((page) => page.slug === child.page.slug)?.revision,
        category: 'research',
        patch: [{ op: 'append', text: ' Moved by the agent.' }],
      })
    )
    assert.equal(moved.page.slug, 'research/conflict-cases')
    assert.match(moved.page.content, /Moved by the agent\.$/)
    const moveWithContent = await save({
      slug: moved.page.slug,
      expectedRevision: moved.page.revision,
      category: 'decisions',
      content: 'Stale body',
    })
    assert(!moveWithContent.ok && moveWithContent.error.startsWith('invalid-save'))
    assert(
      listKnowledgePagesAt(directory).some((page) => page.slug === moved.page.slug),
      'A rejected save must not move'
    )
    const intoItself = await save({
      slug: spec.page.slug,
      expectedRevision: retitled.page.revision,
      parentSlug: spec.page.slug,
    })
    assert(!intoItself.ok && intoItself.error.startsWith('wiki-move-into-itself'))

    space.maintenanceMode = 'suggest'
    const proposed = saved(
      await save({
        slug: spec.page.slug,
        expectedRevision: retitled.page.revision,
        patch: [{ op: 'prepend', text: 'Draft. ' }],
      })
    )
    assert.equal(proposed.status, 'proposed')
    assert.equal(proposals.length, 1)
    assert.equal(
      listKnowledgePagesAt(directory).find((page) => page.slug === spec.page.slug)?.revision,
      retitled.page.revision
    )
  } finally {
    closeWikiHistoryStore()
    rmSync(profile, { recursive: true, force: true })
  }
})
