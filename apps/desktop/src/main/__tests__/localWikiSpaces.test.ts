import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { WikiPageUpdate } from '@remember/shared'

const profile = mkdtempSync(join(tmpdir(), 'remember-local-spaces-'))
const electronKey = '__rememberLocalSpacesElectron'
Object.assign(globalThis, {
  [electronKey]: {
    app: { isPackaged: false, getPath: () => profile, getLocale: () => 'en-US' },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (value: string) => Buffer.from(value),
      decryptString: (value: Buffer) => value.toString(),
    },
    shell: {},
    nativeImage: {},
    nativeTheme: {},
  },
})
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'electron'
      ? { url: 'remember-test:local-electron', shortCircuit: true }
      : next(specifier, context)
  },
  load(url, context, next) {
    return url === 'remember-test:local-electron'
      ? {
          format: 'module',
          source: `export const { app, safeStorage, shell, nativeImage, nativeTheme } = globalThis.${electronKey}`,
          shortCircuit: true,
        }
      : next(url, context)
  },
})
const store = await import('../wikiSpaceStore')
const { initializeKnowledgeStore } = await import('../dailyReview/knowledgeStore')
const { closeWikiHistoryStore } = await import('../wikiHistoryStore')
hooks.deregister()
Reflect.deleteProperty(globalThis, electronKey)

after(() => {
  closeWikiHistoryStore()
  rmSync(profile, { force: true, recursive: true })
})

test('local Spaces preserve AI memory, project history and revision protection across restart without network access', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Local Spaces must not use a network service'))
  initializeKnowledgeStore(profile)
  assert.deepEqual(
    store.getWikiOverview([]).spaces.map((space) => space.id),
    ['personal']
  )

  const created = store.createLocalWikiSpace({ name: 'Research', description: '' }, [])
  const research = created.spaces.find((space) => space.name === 'Research')
  assert(research)
  const review = store
    .createLocalWikiSpace({ name: 'Reviewed memory', description: '' }, [])
    .spaces.find((space) => space.name === 'Reviewed memory')
  assert(review)
  await store.updateWikiSpace({ spaceId: review.id, maintenanceMode: 'suggest' }, [])

  const personal = await store.createWikiPage({
    spaceId: 'personal',
    category: 'projects',
    title: 'Robot research',
    content: 'Compare commercial machine jobs.',
  })
  const project = personal.find((page) => page.slug === 'projects/robot-research')
  assert(project?.revision)
  await store.createWikiPage({
    spaceId: 'personal',
    category: 'projects',
    parentSlug: project.slug,
    title: 'Candidates',
    content: 'Cleaning robots.',
  })
  await store.moveWikiProject(
    {
      projectSlug: project.slug,
      sourceSpaceId: 'personal',
      destinationSpaceId: research.id,
    },
    []
  )
  assert(!(await store.listWikiPages('personal')).some((page) => page.slug === project.slug))
  assert.equal(
    store.getWikiPageHistoryForSpace({ spaceId: research.id, slug: project.slug }).headRevisionId,
    project.revision
  )

  const updates: WikiPageUpdate[] = [
    {
      slug: 'projects/robot-research/costs',
      title: 'Costs',
      content: 'Compare maintenance costs alongside purchase price.',
      summary: 'Added the cost comparison.',
      changeType: 'created',
      suggestedSpaceId: null,
    },
  ]
  await store.applyKnowledgeUpdatesByProject('day-1', Date.now(), updates)
  assert((await store.listWikiPages(research.id)).some((page) => page.slug === updates[0].slug))
  assert(!(await store.listWikiPages('personal')).some((page) => page.slug === updates[0].slug))

  const reviewedUpdate = { ...updates[0], slug: 'documents/budget', title: 'Budget', suggestedSpaceId: review.id }
  await store.applyKnowledgeUpdatesByProject('day-1', Date.now(), [reviewedUpdate], {
    sourceId: 'test://reviewed-memory',
    expectedPages: [],
    explicitDestinations: true,
  })
  const proposal = store.getWikiOverview([]).suggestions.find((suggestion) => suggestion.suggestedSpaceId === review.id)
  assert(proposal)
  assert(!(await store.listWikiPages(review.id)).some((page) => page.slug === reviewedUpdate.slug))
  await store.applyKnowledgeSuggestion({ suggestionId: proposal.id }, [])
  assert((await store.listWikiPages(review.id)).some((page) => page.slug === reviewedUpdate.slug))

  const analyzed = await store.wikiPagesForAnalysis()
  await store.saveWikiPage({
    spaceId: research.id,
    slug: project.slug,
    title: project.title,
    content: 'Human correction.',
    expectedRevision: project.revision,
    strictRevision: true,
  })
  await assert.rejects(
    store.applyKnowledgeUpdatesByProject(
      'day-2',
      Date.now(),
      [
        {
          ...updates[0],
          slug: project.slug,
          title: project.title,
          content: 'Stale model result.',
          changeType: 'updated',
          suggestedSpaceId: research.id,
        },
      ],
      { sourceId: 'test://stale-memory', expectedPages: analyzed, explicitDestinations: true }
    ),
    /wiki-page-conflict/
  )

  closeWikiHistoryStore()
  initializeKnowledgeStore(profile)
  assert.equal(store.getWikiOverview([]).spaces.length, 3)
  const snapshot = await store.readWikiContextSnapshot(research.id)
  assert.equal(snapshot.state, 'fresh')
  assert.equal(snapshot.pages.find((page) => page.slug === project.slug)?.content, 'Human correction.')
  assert(snapshot.pages.some((page) => page.slug === updates[0].slug))
  assert.equal(store.getWikiPageHistoryForSpace({ spaceId: research.id, slug: project.slug }).revisions.length, 2)

  store.removeLocalWikiSpace({ spaceId: review.id }, [])
  assert.equal(store.getWikiOverview([]).spaces.length, 2)
  await assert.rejects(store.listWikiPages(review.id), /wiki-space-not-found/)
  assert.throws(() => store.removeLocalWikiSpace({ spaceId: 'personal' }, []), /invalid-wiki-space-removal/)
  assert((await store.listWikiPages(research.id)).some((page) => page.slug === project.slug))
})

test('an edit during asynchronous AI preparation rejects the whole local batch before any write', async () => {
  initializeKnowledgeStore(profile)
  const pages = await store.createWikiPage({
    spaceId: 'personal',
    category: 'documents',
    title: 'Plan',
    content: 'Original.',
  })
  const plan = pages.find((page) => page.slug === 'documents/plan')
  assert(plan?.revision)
  const expectedPages = await store.wikiPagesForAnalysis()
  await assert.rejects(
    store.applyKnowledgeUpdatesByProject(
      'day-3',
      Date.now(),
      [
        {
          slug: 'documents/new-finding',
          title: 'Finding',
          content: 'Must remain unwritten.',
          summary: 'Added a finding.',
          changeType: 'created',
          suggestedSpaceId: 'personal',
        },
        {
          slug: plan.slug,
          title: plan.title,
          content: 'AI result.',
          summary: 'Updated plan.',
          changeType: 'updated',
          suggestedSpaceId: 'personal',
        },
      ],
      {
        sourceId: 'test://concurrent-memory',
        expectedPages,
        explicitDestinations: true,
        assertCurrent: async () => {
          await store.saveWikiPage({
            spaceId: 'personal',
            slug: plan.slug,
            title: plan.title,
            content: 'New human decision.',
            expectedRevision: plan.revision,
            strictRevision: true,
          })
          return true
        },
      }
    ),
    /wiki-page-conflict/
  )
  const current = await store.listWikiPages('personal')
  assert.equal(current.find((page) => page.slug === plan.slug)?.content, 'New human decision.')
  assert(!current.some((page) => page.slug === 'documents/new-finding'))
})

test('deleting a page outside projects deletes its subpages too', async () => {
  initializeKnowledgeStore(profile)
  await store.createWikiPage({ spaceId: 'personal', category: 'concepts', title: 'Sync', content: 'Parent' })
  await store.createWikiPage({
    spaceId: 'personal',
    category: 'concepts',
    parentSlug: 'concepts/sync',
    title: 'Conflicts',
    content: 'Child',
  })
  const remaining = await store.deleteWikiPage({ spaceId: 'personal', slug: 'concepts/sync' })
  assert(!remaining.some((page) => page.slug === 'concepts/sync' || page.slug.startsWith('concepts/sync/')))
})

test('pinned pages are validated, kept in order and dropped when their page is deleted', async () => {
  initializeKnowledgeStore(profile)
  await store.createWikiPage({ spaceId: 'personal', category: 'decisions', title: 'Pricing', content: 'A' })
  await store.createWikiPage({ spaceId: 'personal', category: 'decisions', title: 'Hiring', content: 'B' })
  await assert.rejects(
    store.updateWikiSpace({ spaceId: 'personal', pinnedSlugs: ['../escape'] }, []),
    /invalid-wiki-space-metadata/
  )
  const pinned = await store.updateWikiSpace(
    { spaceId: 'personal', pinnedSlugs: ['decisions/hiring', 'decisions/pricing', 'decisions/hiring'] },
    []
  )
  assert.deepEqual(pinned.spaces.find((space) => space.id === 'personal')?.pinnedSlugs, [
    'decisions/hiring',
    'decisions/pricing',
  ])
  await store.deleteWikiPage({ spaceId: 'personal', slug: 'decisions/hiring' })
  assert.deepEqual(store.getWikiOverview([]).spaces.find((space) => space.id === 'personal')?.pinnedSlugs, [
    'decisions/pricing',
  ])
  const page = (await store.listWikiPages('personal')).find((candidate) => candidate.slug === 'decisions/pricing')
  assert.deepEqual(page?.updatedBy, { actor: 'user', sourceId: 'editor' })
})

test('moving a page carries its subpages, history, links and pins, within and across Spaces', async () => {
  initializeKnowledgeStore(profile)
  const create = (category: string, title: string, content: string, parentSlug?: string) =>
    store.createWikiPage({ spaceId: 'personal', category, title, content, ...(parentSlug ? { parentSlug } : {}) })
  await create('concepts', 'Sync', 'Root note')
  await create('concepts', 'Conflicts', 'See [the root](concepts/sync).', 'concepts/sync')
  await create('projects', 'App', 'Read [sync](concepts/sync) and [conflicts](./concepts/sync/conflicts.md).')
  await create('decisions', 'Sync', 'Occupies the target slug')
  await store.updateWikiSpace({ spaceId: 'personal', pinnedSlugs: ['concepts/sync/conflicts'] }, [])

  await assert.rejects(
    store.moveWikiPage({ spaceId: 'personal', slug: 'concepts/sync', parentSlug: 'concepts/sync/conflicts' }),
    /wiki-move-into-itself/
  )
  const moved = await store.moveWikiPage({ spaceId: 'personal', slug: 'concepts/sync', parentSlug: 'projects/app' })
  assert.deepEqual(moved, { spaceId: 'personal', slug: 'projects/app/sync' })
  const pages = await store.listWikiPages('personal')
  const bySlug = new Map(pages.map((page) => [page.slug, page]))
  assert(!bySlug.has('concepts/sync') && !bySlug.has('concepts/sync/conflicts'))
  assert.equal(bySlug.get('projects/app/sync/conflicts')?.content, 'See [the root](projects/app/sync).')
  assert.equal(
    bySlug.get('projects/app')?.content,
    'Read [sync](projects/app/sync) and [conflicts](./projects/app/sync/conflicts.md).'
  )
  assert.ok(store.getWikiPageHistoryForSpace({ spaceId: 'personal', slug: 'projects/app/sync' }).revisions.length > 0)
  assert.deepEqual(store.getWikiOverview([]).spaces.find((space) => space.id === 'personal')?.pinnedSlugs, [
    'projects/app/sync/conflicts',
  ])

  const collision = await store.moveWikiPage({ spaceId: 'personal', slug: 'projects/app/sync', category: 'decisions' })
  assert.equal(collision.slug, 'decisions/sync-2')

  const other = store.createLocalWikiSpace({ name: 'Move target', description: '' }, [])
  const destination = other.spaces.find((space) => space.name === 'Move target')
  assert(destination)
  const crossed = await store.moveWikiPage({
    spaceId: 'personal',
    slug: 'decisions/sync-2',
    destinationSpaceId: destination.id,
    category: 'research',
  })
  assert.deepEqual(crossed, { spaceId: destination.id, slug: 'research/sync-2' })
  const destinationPages = await store.listWikiPages(destination.id)
  assert.deepEqual(
    destinationPages
      .map((page) => page.slug)
      .filter((slug) => slug !== 'index' && slug !== 'log')
      .sort(),
    ['research/sync-2', 'research/sync-2/conflicts']
  )
  assert(!(await store.listWikiPages('personal')).some((page) => page.slug.startsWith('decisions/sync-2')))
  assert.match(
    (await store.listWikiPages('personal')).find((page) => page.slug === 'projects/app')?.content ?? '',
    new RegExp(`\\[sync\\]\\(/wiki/page/\\?space=${destination.id}&slug=research%2Fsync-2\\)`)
  )
})

test('a move keeps attachments in place and links back to pages that stayed in the source Space', async () => {
  initializeKnowledgeStore(profile)
  await store.createWikiPage({ spaceId: 'personal', category: 'people', title: 'Alice', content: 'Owner' })
  await store.createWikiPage({
    spaceId: 'personal',
    category: 'concepts',
    title: 'Graph',
    content: 'Ask [Alice](people/alice).',
  })
  await store.createWikiPage({
    spaceId: 'personal',
    category: 'concepts',
    parentSlug: 'concepts/graph',
    title: 'Edges',
    content: 'Child',
  })
  const attachment = join(profile, 'daily-review/wiki/concepts/graph/diagram.png')
  writeFileSync(attachment, 'image')
  const target = store
    .createLocalWikiSpace({ name: 'Graphs', description: '' }, [])
    .spaces.find((space) => space.name === 'Graphs')
  assert(target)
  await store.moveWikiPage({
    spaceId: 'personal',
    slug: 'concepts/graph',
    destinationSpaceId: target.id,
    category: 'concepts',
  })
  assert(existsSync(attachment), 'Files that are not pages must never be deleted by a move')
  const moved = (await store.listWikiPages(target.id)).find((page) => page.slug === 'concepts/graph')
  assert.equal(moved?.content, 'Ask [Alice](/wiki/page/?space=personal&slug=people%2Falice).')
})
