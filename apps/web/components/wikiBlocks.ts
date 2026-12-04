import { mergeAttributes, Node } from '@tiptap/react'

export const CALLOUT_TYPES = ['note', 'tip', 'important', 'warning', 'caution'] as const

function quoteLines(markdown: string) {
  return markdown
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n')
}

/** GitHub alert callout: `> [!NOTE]` followed by quoted Markdown. GitHub, agents and Linear read the same syntax. */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      type: {
        default: 'note',
        parseHTML: (element) => element.getAttribute('data-callout') ?? 'note',
        renderHTML: (attributes) => ({ 'data-callout': attributes.type }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'aside[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['aside', mergeAttributes(HTMLAttributes, { class: 'wiki-callout' }), 0]
  },

  markdownTokenizer: {
    name: 'callout',
    level: 'block',
    start: (source) => source.search(/^> \[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*$/im),
    tokenize: (source, _tokens, lexer) => {
      const match = /^> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)((?:>.*(?:\n|$))*)/i.exec(source)
      if (!match) return undefined
      const body = (match[2] ?? '')
        .replace(/\n$/, '')
        .split('\n')
        .map((line) => line.replace(/^> ?/, ''))
        .join('\n')
      return { type: 'callout', raw: match[0], calloutType: match[1].toLowerCase(), tokens: lexer.blockTokens(body) }
    },
  },

  parseMarkdown: (token, helpers) => {
    const children = helpers.parseChildren(token.tokens ?? [])
    return helpers.createNode(
      'callout',
      { type: token.calloutType ?? 'note' },
      children.length ? children : [helpers.createNode('paragraph')]
    )
  },

  renderMarkdown: (node, helpers) => {
    const body = (node.content ?? []).map((child) => helpers.renderChildren([child])).join('\n\n')
    return `> [!${String(node.attrs?.type ?? 'note').toUpperCase()}]\n${quoteLines(body)}`
  },
})

/**
 * The line that closes the section opened on line 0: the bare `+++` at the same nesting depth, ignoring lines
 * inside fenced code blocks. -1 when the section is never closed.
 */
export function collapsibleCloseLine(lines: string[]) {
  let depth = 0
  let fence: string | null = null
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index]
    const fenceMarker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
    if (fenceMarker) {
      if (!fence) fence = fenceMarker
      else if (fenceMarker.startsWith(fence[0]) && fenceMarker.length >= fence.length) fence = null
      continue
    }
    if (fence) continue
    if (/^\+\+\+[ \t]+\S/.test(line)) depth += 1
    else if (/^\+\+\+[ \t]*$/.test(line)) {
      if (depth === 0) return index
      depth -= 1
    }
  }
  return -1
}

/** Collapsible section: `+++ Title`, Markdown, then `+++`, the syntax Linear's editor and MCP use. */
export const Collapsible = Node.create({
  name: 'collapsible',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      summary: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-summary') ?? '',
        renderHTML: (attributes) => ({ 'data-summary': attributes.summary }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-collapsible]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-collapsible': '' }), 0]
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      let open = true
      const dom = document.createElement('div')
      dom.className = 'wiki-collapsible'
      const header = document.createElement('div')
      header.className = 'flex items-center gap-1'
      header.contentEditable = 'false'
      const toggle = document.createElement('button')
      toggle.type = 'button'
      toggle.className =
        'flex size-6 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100 transition-transform duration-150'
      toggle.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>'
      const summary = document.createElement('input')
      summary.className =
        'min-w-0 flex-1 bg-transparent font-medium text-slate-900 outline-none placeholder:text-slate-400'
      summary.placeholder = 'Section title'
      summary.setAttribute('aria-label', 'Section title')
      summary.value = String(node.attrs.summary ?? '')
      summary.readOnly = !editor.isEditable
      const content = document.createElement('div')
      content.className = 'pl-7'
      const render = () => {
        toggle.setAttribute('aria-expanded', String(open))
        toggle.setAttribute('aria-label', open ? 'Collapse section' : 'Expand section')
        toggle.style.transform = open ? 'rotate(90deg)' : ''
        content.hidden = !open
      }
      toggle.addEventListener('click', () => {
        open = !open
        render()
      })
      summary.addEventListener('input', () => {
        const position = typeof getPos === 'function' ? getPos() : undefined
        if (position === undefined) return
        editor.view.dispatch(
          editor.view.state.tr.setNodeAttribute(position, 'summary', summary.value.replace(/[\r\n]/g, ' '))
        )
      })
      summary.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          const position = typeof getPos === 'function' ? getPos() : undefined
          if (position !== undefined)
            editor
              .chain()
              .focus(position + 2)
              .run()
        }
      })
      header.append(toggle, summary)
      dom.append(header, content)
      render()
      return {
        dom,
        contentDOM: content,
        // Toggling `hidden` on the content and anything in the header are this view's own changes, not edits.
        ignoreMutation: (mutation) =>
          header.contains(mutation.target as globalThis.Node) ||
          (mutation.type === 'attributes' && (mutation.target === content || mutation.target === dom)),
        stopEvent: (event) => header.contains(event.target as globalThis.Node),
        update: (updated) => {
          if (updated.type.name !== 'collapsible') return false
          const next = String(updated.attrs.summary ?? '')
          if (summary.value !== next) summary.value = next
          return true
        },
      }
    }
  },

  markdownTokenizer: {
    name: 'collapsible',
    level: 'block',
    start: (source) => source.search(/^\+\+\+[ \t]+\S/m),
    tokenize: (source, _tokens, lexer) => {
      const lines = source.split('\n')
      const opener = /^\+\+\+[ \t]+(\S.*)$/.exec(lines[0] ?? '')
      const close = opener ? collapsibleCloseLine(lines) : -1
      if (!opener || close < 0) return undefined
      const raw = lines.slice(0, close + 1).join('\n') + (close + 1 < lines.length ? '\n' : '')
      return {
        type: 'collapsible',
        raw,
        summary: opener[1].trim(),
        tokens: lexer.blockTokens(lines.slice(1, close).join('\n')),
      }
    },
  },

  parseMarkdown: (token, helpers) => {
    const children = helpers.parseChildren(token.tokens ?? [])
    return helpers.createNode(
      'collapsible',
      { summary: token.summary ?? '' },
      children.length ? children : [helpers.createNode('paragraph')]
    )
  },

  renderMarkdown: (node, helpers) => {
    const body = (node.content ?? []).map((child) => helpers.renderChildren([child])).join('\n\n')
    return `+++ ${String(node.attrs?.summary ?? '').trim() || 'Details'}\n\n${body}\n\n+++`
  },
})
