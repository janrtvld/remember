const RELATIVE_WIKI_LINK = /^(\.\/)?([a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?(?:\/[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?)+)(\.md)?$/

/**
 * Points Markdown links at pages' new slugs after a move. Links are relative to a Space (`projects/x`,
 * `./projects/x.md`) or app routes (`/wiki/page/?space=…&slug=…`).
 *
 * - `linksResolvedIn`: the Space this content's relative links pointed into before the move.
 * - `pageSpaceId`: where the page holding this content lives now. A relative link stays relative only when it
 *   still resolves there; otherwise it becomes an app route into the Space where its page lives.
 */
export function rewriteWikiLinks(
  content: string,
  moves: ReadonlyMap<string, string>,
  context: { linksResolvedIn: string; pageSpaceId: string; sourceSpaceId: string; destinationSpaceId: string }
) {
  const appRoute = (slug: string) =>
    `/wiki/page/?${new URLSearchParams({ space: context.destinationSpaceId, slug }).toString()}`

  return content.replace(/\]\(([^)\s]+)\)/g, (link, href: string) => {
    if (href.startsWith('/wiki/page/?')) {
      const parameters = new URLSearchParams(href.slice('/wiki/page/?'.length))
      const moved = parameters.get('space') === context.sourceSpaceId && moves.get(parameters.get('slug') ?? '')
      return moved ? `](${appRoute(moved)})` : link
    }
    if (context.linksResolvedIn !== context.sourceSpaceId) return link
    const relative = RELATIVE_WIKI_LINK.exec(href)
    if (!relative) return link
    const moved = moves.get(relative[2])
    if (!moved) {
      // A page that left its Space keeps pointing at pages that stayed behind, by their app route there.
      if (context.pageSpaceId === context.sourceSpaceId) return link
      return `](/wiki/page/?${new URLSearchParams({ space: context.sourceSpaceId, slug: relative[2] }).toString()})`
    }
    return context.pageSpaceId === context.destinationSpaceId
      ? `](${relative?.[1] ?? ''}${moved}${relative?.[3] ?? ''})`
      : `](${appRoute(moved)})`
  })
}
