import { createHash } from 'node:crypto'
import {
  type CreateWikiPageInput,
  type MoveWikiPageInput,
  type MoveWikiPageResult,
  type SaveWikiPageInput,
  WIKI_PAGE_CATEGORIES,
  type WikiPage,
  type WikiPageHistory,
  type WikiSpace,
} from '@remember/shared'
import type { AgentContextRequest } from './agentContextService'
import { applyWikiPatch, parseWikiPatch, WikiAgentError, type WikiPatchOperation } from './wikiPatch'

const MAX_WIKI_CONTENT_LENGTH = 500_000
export const WIKI_AGENT_CATEGORIES = WIKI_PAGE_CATEGORIES
/** `documents` predates the category set; existing CLI writes may still create pages there. */
const CREATABLE_CATEGORIES: readonly string[] = [...WIKI_AGENT_CATEGORIES, 'documents']

export type WikiCliRequest =
  | ({ id: string; action: 'agent.context' } & AgentContextRequest)
  | { id: string; action: 'agent.context.ack'; packetId: string }
  | { id: string; action: 'wiki.spaces' }
  | { id: string; action: 'brief.read' }
  | {
      id: string
      action: 'wiki.ensure' | 'wiki.find-source'
      spaceId: string
      source: string
      title: string
      content: string
      client: string
      summary: string
    }
  | { id: string; action: 'wiki.changes'; spaceId: string; cursor?: string }
  | {
      id: string
      action: 'wiki.patch'
      spaceId: string
      slug: string
      expectedRevision: string
      before: string
      after: string
      client: string
      summary: string
    }
  | {
      id: string
      action: 'wiki.save'
      spaceId: string
      slug?: string
      title?: string
      content?: string
      patch?: WikiPatchOperation[]
      expectedRevision?: string
      category?: string
      parentSlug?: string
      client: string
      summary?: string
    }
  | { id: string; action: 'wiki.list'; spaceId: string }
  | { id: string; action: 'wiki.search'; spaceId: string; query: string; limit?: number }
  | { id: string; action: 'wiki.read'; spaceId: string; slug: string }
  | {
      id: string
      action: 'wiki.write'
      spaceId: string
      slug?: string
      title: string
      content: string
      expectedRevision?: string
      category?: string
      parentSlug?: string
      client?: string
    }

export type WikiCliResponse = { id: string; ok: true; result: unknown } | { id: string; ok: false; error: string }

export interface WikiCliDependencies {
  getHistory?: (spaceId: string, slug: string) => WikiPageHistory | Promise<WikiPageHistory>
  getSpaces: () => WikiSpace[] | Promise<WikiSpace[]>
  listPages: (spaceId: string) => Promise<WikiPage[]>
  createPage: (input: CreateWikiPageInput) => Promise<WikiPage[]>
  savePage: (input: SaveWikiPageInput) => Promise<WikiPage[]>
  deletePage: (spaceId: string, slug: string) => Promise<WikiPage[]>
  proposePage: (request: Extract<WikiCliRequest, { action: 'wiki.write' }>) => Promise<unknown>
  /** Moves a page and its subpages; absent where the caller may not move pages. */
  movePage?: (input: MoveWikiPageInput) => Promise<MoveWikiPageResult>
  /** Only the local agent socket serves the person's brief; scoped memory tools leave this out. */
  readBrief?: () => Promise<unknown>
}

function requiredString(value: unknown, error: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(error)
  return value.trim()
}

function optionalString(value: unknown, error: string) {
  if (value == null) return undefined
  return requiredString(value, error)
}

export function parseWikiCliRequest(value: unknown): WikiCliRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid-request')
  const input = value as Record<string, unknown>
  const id = requiredString(input.id, 'invalid-request-id')
  const action = requiredString(input.action, 'invalid-request-action')

  if (action === 'agent.context.ack')
    return { id, action, packetId: requiredString(input.packetId, 'context-packet-required') }
  if (action === 'agent.context') {
    if (input.provider !== 'codex' && input.provider !== 'claude') throw new Error('invalid-agent-provider')
    if (input.event !== 'SessionStart' && input.event !== 'UserPromptSubmit') throw new Error('invalid-context-event')
    const cwd = requiredString(input.cwd, 'context-directory-required')
    if (!cwd.startsWith('/') || cwd.includes('\0')) throw new Error('invalid-context-directory')
    return {
      id,
      action,
      provider: input.provider,
      event: input.event,
      sessionId: requiredString(input.sessionId, 'context-session-required').slice(0, 200),
      cwd,
      prompt: typeof input.prompt === 'string' ? input.prompt.slice(0, 16_000) : '',
    }
  }
  if (action === 'wiki.spaces' || action === 'brief.read') return { id, action }
  const spaceId = requiredString(input.spaceId, 'wiki-space-required')
  if (action === 'wiki.changes') return { id, action, spaceId, cursor: optionalString(input.cursor, 'invalid-cursor') }
  if (action === 'wiki.ensure' || action === 'wiki.find-source') {
    const source = canonicalSource(requiredString(input.source, 'source-required'))
    return {
      id,
      action,
      spaceId,
      source,
      title: action === 'wiki.ensure' ? requiredString(input.title, 'wiki-title-required') : '',
      content: typeof input.content === 'string' ? input.content.slice(0, MAX_WIKI_CONTENT_LENGTH) : '',
      client: optionalString(input.client, 'invalid-client') ?? 'unknown',
      summary: optionalString(input.summary, 'invalid-summary') ?? 'Onderzoek gestart',
    }
  }
  if (action === 'wiki.patch')
    return {
      id,
      action,
      spaceId,
      slug: requiredString(input.slug, 'wiki-slug-required'),
      expectedRevision: requiredString(input.expectedRevision, 'wiki-revision-required'),
      before:
        typeof input.before === 'string' && input.before.length > 0
          ? input.before
          : requiredString(input.before, 'patch-before-required'),
      after: typeof input.after === 'string' ? input.after : '',
      client: requiredString(input.client, 'client-required'),
      summary: requiredString(input.summary, 'summary-required'),
    }
  if (action === 'wiki.save') {
    if (input.content != null && input.patch != null)
      throw new WikiAgentError('invalid-save', 'Nothing was saved. Send either `content` or `patch`, not both.')
    const content = input.content == null ? undefined : typeof input.content === 'string' ? input.content : null
    if (content === null)
      throw new WikiAgentError('invalid-save', 'Nothing was saved. `content` must be Markdown text.')
    if (content && content.length > MAX_WIKI_CONTENT_LENGTH) throw new Error('wiki-content-too-large')
    const slug = optionalString(input.slug, 'invalid-wiki-slug')
    const expectedRevision = optionalString(input.expectedRevision, 'invalid-wiki-revision')
    const summary = optionalString(input.summary, 'invalid-summary')
    return {
      id,
      action,
      spaceId,
      ...(slug ? { slug } : {}),
      ...(optionalString(input.title, 'invalid-wiki-title')
        ? { title: optionalString(input.title, 'invalid-wiki-title') }
        : {}),
      ...(content !== undefined ? { content } : {}),
      ...(input.patch != null ? { patch: parseWikiPatch(input.patch) } : {}),
      ...(expectedRevision ? { expectedRevision } : {}),
      ...(optionalString(input.category, 'invalid-wiki-category')
        ? { category: optionalString(input.category, 'invalid-wiki-category') }
        : {}),
      ...(optionalString(input.parentSlug, 'invalid-wiki-parent')
        ? { parentSlug: optionalString(input.parentSlug, 'invalid-wiki-parent') }
        : {}),
      client: optionalString(input.client, 'invalid-client')?.slice(0, 80) ?? 'agent',
      ...(summary ? { summary: summary.slice(0, 300) } : {}),
    }
  }
  if (action === 'wiki.list') return { id, action, spaceId }
  if (action === 'wiki.search') {
    const query = requiredString(input.query, 'wiki-query-required')
    const limit =
      typeof input.limit === 'number' && Number.isFinite(input.limit)
        ? Math.max(1, Math.min(200, input.limit))
        : undefined
    return { id, action, spaceId, query, ...(limit ? { limit } : {}) }
  }
  if (action === 'wiki.read') {
    return { id, action, spaceId, slug: requiredString(input.slug, 'wiki-slug-required') }
  }
  if (action === 'wiki.write') {
    const content = typeof input.content === 'string' ? input.content : ''
    if (content.length > MAX_WIKI_CONTENT_LENGTH) throw new Error('wiki-content-too-large')
    return {
      id,
      action,
      spaceId,
      slug: optionalString(input.slug, 'invalid-wiki-slug'),
      title: requiredString(input.title, 'wiki-title-required'),
      content,
      ...(optionalString(input.expectedRevision, 'invalid-wiki-revision')
        ? { expectedRevision: optionalString(input.expectedRevision, 'invalid-wiki-revision') }
        : {}),
      category: optionalString(input.category, 'invalid-wiki-category'),
      parentSlug: optionalString(input.parentSlug, 'invalid-wiki-parent'),
      ...(optionalString(input.client, 'invalid-client')
        ? { client: optionalString(input.client, 'invalid-client')?.slice(0, 80) }
        : {}),
    }
  }
  throw new Error('unknown-request-action')
}

function findPage(pages: WikiPage[], slug: string) {
  const page = pages.find((candidate) => candidate.slug === slug)
  if (!page) throw new Error('wiki-page-not-found')
  return page
}

async function assertSpace(dependencies: WikiCliDependencies, spaceId: string) {
  const spaces = await dependencies.getSpaces()
  const space = spaces.find((candidate) => candidate.id === spaceId)
  if (!space) throw new Error('wiki-space-not-found')
  return space
}

type WikiSaveRequest = Extract<WikiCliRequest, { action: 'wiki.save' }>

function conflict(page: WikiPage, expectedRevision: string) {
  return new WikiAgentError(
    'wiki-page-conflict',
    `Nothing was saved. "${page.title}" changed after revision ${expectedRevision}; it is now at ${page.revision}. Read the page again, reapply your edit to the current text, and save with the new revision.`
  )
}

/**
 * One save verb for agents: creates a page, or updates the title and body of an existing page
 * with full content or atomic patch edits. Updates always require the revision the agent read.
 */
async function saveFromAgent(
  dependencies: WikiCliDependencies,
  space: WikiSpace,
  request: WikiSaveRequest
): Promise<
  { status: 'created' | 'updated' | 'unchanged' | 'moved'; page: WikiPage } | { status: 'proposed'; proposal: unknown }
> {
  const pages = await dependencies.listPages(request.spaceId)
  const contribution = {
    client: request.client,
    summary: request.summary ?? `${request.slug ? 'Edited' : 'Created'} ${request.title ?? request.slug}`,
  }

  if (!request.slug) {
    if (request.patch)
      throw new WikiAgentError(
        'invalid-save',
        'Nothing was saved. `patch` edits an existing page; pass `slug` and `expectedRevision`, or send `content` to create.'
      )
    if (request.expectedRevision)
      throw new WikiAgentError(
        'invalid-save',
        'Nothing was saved. `expectedRevision` is only for updates; pass the page `slug` too.'
      )
    if (!request.title)
      throw new WikiAgentError('wiki-title-required', 'Nothing was saved. A new page needs a `title`.')
    let category = request.category
    if (request.parentSlug) {
      const parent = pages.find((page) => page.slug === request.parentSlug)
      if (!parent)
        throw new WikiAgentError(
          'wiki-parent-not-found',
          `Nothing was saved. No page "${request.parentSlug}" exists in this Space to hold the new page.`
        )
      const parentCategory = parent.slug.split('/')[0]
      if (category && category !== parentCategory)
        throw new WikiAgentError(
          'invalid-wiki-parent',
          `Nothing was saved. The parent "${parent.title}" is in ${parentCategory}, not ${category}; omit \`category\` when you pass a parent.`
        )
      category = parentCategory
    }
    if (!category || (!request.parentSlug && !CREATABLE_CATEGORIES.includes(category)))
      throw new WikiAgentError(
        'wiki-category-required',
        `Nothing was saved. Choose a \`category\` for the new page (${WIKI_AGENT_CATEGORIES.join(', ')}) or a \`parent\` page.`
      )
    const content = request.content ?? ''
    if (space.maintenanceMode === 'suggest')
      return {
        status: 'proposed',
        proposal: await dependencies.proposePage({
          id: request.id,
          action: 'wiki.write',
          spaceId: request.spaceId,
          title: request.title,
          content,
          category,
          ...(request.parentSlug ? { parentSlug: request.parentSlug } : {}),
        }),
      }
    const createdPages = await dependencies.createPage({
      spaceId: request.spaceId,
      category,
      title: request.title,
      content,
      contribution,
      ...(request.parentSlug ? { parentSlug: request.parentSlug } : {}),
    })
    const created = createdPages.filter(
      (page) => !['index', 'log'].includes(page.slug) && !pages.some((candidate) => candidate.slug === page.slug)
    )
    if (created.length !== 1) throw new Error('wiki-page-creation-unverified')
    return { status: 'created', page: created[0] }
  }

  let page = pages.find((candidate) => candidate.slug === request.slug)
  if (!page)
    throw new WikiAgentError(
      'wiki-page-not-found',
      `Nothing was saved. No page "${request.slug}" exists in this Space. Search or list the Space for the exact slug.`
    )
  if (!request.expectedRevision)
    throw new WikiAgentError(
      'wiki-revision-required',
      `Nothing was saved. Pass \`expectedRevision\` (now ${page.revision}) from the copy you read, so newer edits are never overwritten.`
    )
  if (page.revision !== request.expectedRevision) throw conflict(page, request.expectedRevision)
  const moving = Boolean(request.category || request.parentSlug)
  if (!moving && request.content === undefined && !request.patch && !request.title)
    throw new WikiAgentError(
      'invalid-save',
      'Nothing was saved. Send a new `title`, `content`, `patch`, `parent` or `category`.'
    )
  if (moving) {
    if (request.content !== undefined)
      throw new WikiAgentError(
        'invalid-save',
        'Nothing was saved. A move rewrites links in the page, so combine `parent` or `category` with `patch` or `title`, not full `content`.'
      )
    if (request.category && request.parentSlug)
      throw new WikiAgentError(
        'invalid-save',
        'Nothing was saved. Move to either a `parent` page or a `category`, not both.'
      )
    if (request.category && !(WIKI_AGENT_CATEGORIES as readonly string[]).includes(request.category))
      throw new WikiAgentError(
        'wiki-category-required',
        `Nothing was saved. Move to one of: ${WIKI_AGENT_CATEGORIES.join(', ')}.`
      )
    if (space.maintenanceMode === 'suggest')
      throw new WikiAgentError(
        'move-requires-auto-mode',
        'Nothing was saved. This Space is in Suggest mode, where pages can only be moved by the person in Remember.'
      )
    if (!dependencies.movePage)
      throw new WikiAgentError('move-unavailable', 'Nothing was saved. Moving pages is not available here.')
    const moved = await dependencies
      .movePage({
        spaceId: request.spaceId,
        slug: page.slug,
        ...(request.parentSlug ? { parentSlug: request.parentSlug } : { category: request.category }),
      })
      .catch((error: unknown) => {
        const code = error instanceof Error ? error.message : 'wiki-move-failed'
        if (code === 'wiki-move-into-itself')
          throw new WikiAgentError(
            code,
            'Nothing was saved. A page cannot be moved under itself or one of its subpages.'
          )
        if (code === 'wiki-parent-not-found')
          throw new WikiAgentError(
            code,
            `Nothing was saved. No page "${request.parentSlug}" exists in this Space to hold the page.`
          )
        throw error
      })
    page = findPage(await dependencies.listPages(request.spaceId), moved.slug)
    if (request.content === undefined && !request.patch && !request.title) return { status: 'moved', page }
  }
  const content = request.patch ? applyWikiPatch(page.content, request.patch) : (request.content ?? page.content)
  if (content.length > MAX_WIKI_CONTENT_LENGTH) throw new Error('wiki-content-too-large')
  const title = request.title ?? page.title
  if (content.trim() === page.content.trim() && title === page.title) return { status: 'unchanged', page }
  if (space.maintenanceMode === 'suggest')
    return {
      status: 'proposed',
      proposal: await dependencies.proposePage({
        id: request.id,
        action: 'wiki.write',
        spaceId: request.spaceId,
        slug: page.slug,
        title,
        content,
        expectedRevision: request.expectedRevision,
      }),
    }
  try {
    const next = await dependencies.savePage({
      spaceId: request.spaceId,
      slug: page.slug,
      title,
      content,
      // A move may rewrite the page's own links and records that revision; patches and titles apply to the moved copy.
      expectedRevision: page.revision ?? request.expectedRevision,
      strictRevision: true,
      contribution,
    })
    return { status: 'updated', page: findPage(next, page.slug) }
  } catch (error) {
    if (error instanceof Error && error.message === 'wiki-page-conflict')
      throw conflict(
        findPage(await dependencies.listPages(request.spaceId), page.slug),
        page.revision ?? request.expectedRevision
      )
    throw error
  }
}

export function canonicalSource(value: string) {
  const url = new URL(value)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('invalid-source-url')
  url.search = ''
  url.hash = ''
  return url.toString().replace(/\/$/, '')
}

function sourceSlug(source: string) {
  return `documents/source-${createHash('sha256').update(source).digest('hex')}`
}

export function createWikiCliRequestHandler(dependencies: WikiCliDependencies) {
  return async (value: unknown): Promise<WikiCliResponse> => {
    let id = 'unknown'
    try {
      const request = parseWikiCliRequest(value)
      id = request.id
      if (request.action === 'agent.context') {
        return {
          id,
          ok: true,
          result: { packetId: '', context: '', pages: [], removed: [], freshness: [], changed: false },
        }
      }
      if (request.action === 'agent.context.ack') {
        return {
          id,
          ok: true,
          result: { acknowledged: false },
        }
      }
      if (request.action === 'wiki.spaces') {
        return { id, ok: true, result: await dependencies.getSpaces() }
      }
      if (request.action === 'brief.read') {
        if (!dependencies.readBrief) throw new Error('brief-unavailable')
        return { id, ok: true, result: await dependencies.readBrief() }
      }
      const space = await assertSpace(dependencies, request.spaceId)
      if (request.action === 'wiki.find-source' || request.action === 'wiki.ensure') {
        const slug = sourceSlug(request.source)
        const existing = (await dependencies.listPages(request.spaceId)).find((page) => page.slug === slug)
        if (existing || request.action === 'wiki.find-source') return { id, ok: true, result: existing ?? null }
        if (space.maintenanceMode === 'suggest') throw new Error('source-creation-requires-auto-mode')
        const pages = await dependencies.createPage({
          spaceId: request.spaceId,
          category: 'documents',
          slug,
          title: request.title,
          content: `Bron: ${request.source}\n\n${request.content}`,
          contribution: { client: request.client, summary: request.summary },
        })
        return { id, ok: true, result: findPage(pages, slug) }
      }
      if (request.action === 'wiki.changes') {
        const pages = (await dependencies.listPages(request.spaceId)).filter(
          (page) => page.slug !== 'index' && page.slug !== 'log'
        )
        let previous: Record<string, string> = {}
        if (request.cursor) {
          const decoded = JSON.parse(Buffer.from(request.cursor, 'base64url').toString())
          if (decoded.spaceId !== request.spaceId || !decoded.revisions || typeof decoded.revisions !== 'object')
            throw new Error('invalid-cursor')
          previous = decoded.revisions
        }
        const revisions = Object.fromEntries(pages.map((page) => [page.slug, page.revision ?? String(page.updatedAt)]))
        const contributions = await Promise.all(
          pages
            .filter((page) => previous[page.slug] !== revisions[page.slug])
            .map(async (page) => {
              const history = await dependencies.getHistory?.(request.spaceId, page.slug)
              const revisions = history?.revisions ?? []
              const since = revisions.findIndex((revision) => revision.id === previous[page.slug])
              return {
                slug: page.slug,
                revisions: (since < 0 ? revisions : revisions.slice(0, since)).map(
                  ({ id, parentRevisionId, createdAt, actor, sourceId, summary }) => ({
                    id,
                    parentRevisionId,
                    createdAt,
                    actor,
                    sourceId,
                    summary,
                  })
                ),
              }
            })
        )
        return {
          id,
          ok: true,
          result: {
            contributions,
            pages: pages.filter((page) => previous[page.slug] !== revisions[page.slug]),
            removed: Object.keys(previous).filter((slug) => !(slug in revisions)),
            cursor: Buffer.from(JSON.stringify({ spaceId: request.spaceId, revisions })).toString('base64url'),
          },
        }
      }
      if (request.action === 'wiki.patch') {
        const saved = await saveFromAgent(dependencies, space, {
          id,
          action: 'wiki.save',
          spaceId: request.spaceId,
          slug: request.slug,
          expectedRevision: request.expectedRevision,
          patch: [{ op: 'replace', old_string: request.before, new_string: request.after }],
          client: request.client,
          summary: request.summary,
        })
        return { id, ok: true, result: saved.status === 'proposed' ? saved.proposal : saved.page }
      }
      if (request.action === 'wiki.save') {
        return { id, ok: true, result: await saveFromAgent(dependencies, space, request) }
      }
      if (request.action === 'wiki.list') {
        return { id, ok: true, result: await dependencies.listPages(request.spaceId) }
      }
      if (request.action === 'wiki.search') {
        const query = request.query.toLocaleLowerCase()
        const pages = (await dependencies.listPages(request.spaceId))
          .filter((page) => `${page.title}\n${page.content}`.toLocaleLowerCase().includes(query))
          .slice(0, request.limit ?? 20)
          .map(({ slug, title, excerpt, updatedAt }) => ({ slug, title, excerpt, updatedAt }))
        return { id, ok: true, result: pages }
      }
      if (request.action === 'wiki.read') {
        return { id, ok: true, result: findPage(await dependencies.listPages(request.spaceId), request.slug) }
      }
      if (request.action !== 'wiki.write') throw new Error('unknown-request-action')
      const saved = await saveFromAgent(dependencies, space, {
        id,
        action: 'wiki.save',
        spaceId: request.spaceId,
        title: request.title,
        content: request.content,
        client: request.client ?? 'cli',
        ...(request.slug ? { slug: request.slug, expectedRevision: request.expectedRevision } : {}),
        ...(request.slug ? {} : { category: request.category ?? 'documents' }),
        ...(request.parentSlug ? { parentSlug: request.parentSlug } : {}),
      })
      return { id, ok: true, result: saved.status === 'proposed' ? saved.proposal : saved.page }
    } catch (error) {
      return { id, ok: false, error: error instanceof Error ? error.message : 'wiki-request-failed' }
    }
  }
}
