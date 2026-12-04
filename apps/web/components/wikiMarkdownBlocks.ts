type MarkdownNode = {
  type: string
  value?: string
  children?: MarkdownNode[]
  data?: { hName?: string; hProperties?: Record<string, unknown> }
}

const CALLOUT_MARKER = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n?/i
const COLLAPSIBLE_OPEN = /^\+\+\+[ \t]+(.+)$/
const COLLAPSIBLE_CLOSE = /^\+\+\+[ \t]*$/

function paragraphText(node: MarkdownNode | undefined) {
  if (node?.type !== 'paragraph' || node.children?.length !== 1 || node.children[0].type !== 'text') return null
  return node.children[0].value ?? ''
}

function markCallout(node: MarkdownNode) {
  const first = node.children?.[0]
  const text = first?.type === 'paragraph' ? first.children?.[0] : undefined
  const match = text?.type === 'text' ? CALLOUT_MARKER.exec(text.value ?? '') : null
  if (!match || !first || !text) return
  text.value = (text.value ?? '').slice(match[0].length)
  if (!text.value && first.children?.length === 1) node.children = node.children?.slice(1)
  node.data = { hName: 'aside', hProperties: { className: ['wiki-callout'], dataCallout: match[1].toLowerCase() } }
}

/** The bare `+++` paragraph that closes the section opened at `start`, counting nested sections. */
function closingIndex(children: MarkdownNode[], start: number) {
  let depth = 0
  for (let position = start + 1; position < children.length; position += 1) {
    const text = paragraphText(children[position]) ?? ''
    if (COLLAPSIBLE_OPEN.test(text)) depth += 1
    else if (COLLAPSIBLE_CLOSE.test(text)) {
      if (depth === 0) return position
      depth -= 1
    }
  }
  return -1
}

function groupCollapsibles(children: MarkdownNode[]) {
  const result: MarkdownNode[] = []
  for (let index = 0; index < children.length; index += 1) {
    const open = COLLAPSIBLE_OPEN.exec(paragraphText(children[index]) ?? '')
    const close = open ? closingIndex(children, index) : -1
    if (!open || close < 0) {
      result.push(children[index])
      continue
    }
    result.push({
      type: 'blockquote',
      data: { hName: 'details', hProperties: { className: ['wiki-collapsible'] } },
      children: [
        { type: 'paragraph', data: { hName: 'summary' }, children: [{ type: 'text', value: open[1].trim() }] },
        ...groupCollapsibles(children.slice(index + 1, close)),
      ],
    })
    index = close
  }
  return result
}

function visit(node: MarkdownNode) {
  if (node.type === 'blockquote') markCallout(node)
  if (node.children) {
    node.children = groupCollapsibles(node.children)
    for (const child of node.children) visit(child)
  }
}

/** Renders Remember's block syntax in read-only Markdown: GitHub alert callouts and `+++ Title` sections. */
export function remarkWikiBlocks() {
  return (tree: MarkdownNode) => visit(tree)
}
