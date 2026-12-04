'use client'

import { useI18n } from '@internal/locales'
import type { Editor } from '@tiptap/react'
import {
  ChevronRight as IconChevronRight,
  CodeXml as IconCode,
  FilePlus as IconFilePlus,
  Heading1 as IconHeading1,
  Heading2 as IconHeading2,
  Heading3 as IconHeading3,
  Info as IconInfo,
  List as IconList,
  ListChecks as IconListChecks,
  ListOrdered as IconListOrdered,
  Minus as IconMinus,
  Quote as IconQuote,
  Table as IconTable,
} from 'lucide-react'
import { type ComponentType, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'

type Range = { from: number; to: number }
type SlashItem = {
  id: string
  label: string
  keywords: string
  shortcut?: string
  icon: ComponentType<{ className?: string }>
  run: (editor: Editor, range: Range) => void
}

/** Keyboard handling the editor delegates while the menu is open; returns true when it used the key. */
export type SlashMenuKeyHandler = (event: KeyboardEvent) => boolean

const SLASH_QUERY = /(?:^|\s)\/([\p{L}\p{N}]{0,24})$/u

function slashMatch(editor: Editor) {
  const { selection } = editor.state
  if (!selection.empty || editor.isActive('codeBlock')) return null
  const { $from } = selection
  if (!$from.parent.isTextblock) return null
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼')
  const match = SLASH_QUERY.exec(before)
  if (!match) return null
  const query = match[1] ?? ''
  return { query, range: { from: selection.from - query.length - 1, to: selection.from } }
}

/** Linear-style "/" block menu: type to filter, arrows to move, Enter to insert, Escape to dismiss. */
export function WikiSlashMenu({
  editor,
  keyHandlerRef,
  onCreatePage,
}: {
  editor: Editor | null
  keyHandlerRef: RefObject<SlashMenuKeyHandler | null>
  onCreatePage?: () => void
}) {
  const { t } = useI18n()
  const [state, setState] = useState<{ query: string; range: Range; top: number; left: number } | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const dismissedAt = useRef<number | null>(null)

  const items = useMemo<SlashItem[]>(() => {
    const all: Array<SlashItem | null> = [
      {
        id: 'h1',
        label: t('Kop 1'),
        keywords: 'heading title h1 kop',
        shortcut: '⌘⌥1',
        icon: IconHeading1,
        run: (e, r) => e.chain().focus().deleteRange(r).setNode('heading', { level: 1 }).run(),
      },
      {
        id: 'h2',
        label: t('Kop 2'),
        keywords: 'heading h2 kop',
        shortcut: '⌘⌥2',
        icon: IconHeading2,
        run: (e, r) => e.chain().focus().deleteRange(r).setNode('heading', { level: 2 }).run(),
      },
      {
        id: 'h3',
        label: t('Kop 3'),
        keywords: 'heading h3 kop',
        shortcut: '⌘⌥3',
        icon: IconHeading3,
        run: (e, r) => e.chain().focus().deleteRange(r).setNode('heading', { level: 3 }).run(),
      },
      {
        id: 'bullet',
        label: t('Opsomming'),
        keywords: 'bulleted list bullet ul opsomming lijst',
        shortcut: '⌘⇧8',
        icon: IconList,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run(),
      },
      {
        id: 'ordered',
        label: t('Genummerde lijst'),
        keywords: 'numbered ordered list ol genummerd lijst',
        shortcut: '⌘⇧7',
        icon: IconListOrdered,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run(),
      },
      {
        id: 'checklist',
        label: t('Checklist'),
        keywords: 'checklist todo task checkbox taak',
        shortcut: '⌘⇧9',
        icon: IconListChecks,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run(),
      },
      {
        id: 'quote',
        label: t('Citaat'),
        keywords: 'blockquote quote citaat',
        shortcut: '⌘⇧B',
        icon: IconQuote,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run(),
      },
      {
        id: 'callout',
        label: t('Callout'),
        keywords: 'callout note tip warning alert aside opmerking waarschuwing',
        icon: IconInfo,
        run: (e, r) => e.chain().focus().deleteRange(r).wrapIn('callout', { type: 'note' }).run(),
      },
      {
        id: 'collapsible',
        label: t('Inklapbare sectie'),
        keywords: 'collapsible toggle details section inklapbaar sectie',
        icon: IconChevronRight,
        run: (e, r) =>
          e
            .chain()
            .focus()
            .deleteRange(r)
            .insertContent({ type: 'collapsible', attrs: { summary: '' }, content: [{ type: 'paragraph' }] })
            .run(),
      },
      {
        id: 'code',
        label: t('Codeblok'),
        keywords: 'code block pre codeblok',
        shortcut: '⌘⌥C',
        icon: IconCode,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run(),
      },
      {
        id: 'table',
        label: t('Tabel'),
        keywords: 'table grid tabel',
        icon: IconTable,
        run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      {
        id: 'divider',
        label: t('Scheidingslijn'),
        keywords: 'divider horizontal rule hr line scheidingslijn',
        icon: IconMinus,
        run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run(),
      },
      onCreatePage
        ? {
            id: 'page',
            label: t('Pagina'),
            keywords: 'page subpage document pagina subpagina',
            icon: IconFilePlus,
            run: (e, r) => {
              e.chain().focus().deleteRange(r).run()
              onCreatePage()
            },
          }
        : null,
    ]
    return all.filter((item): item is SlashItem => item !== null)
  }, [onCreatePage, t])

  const visible = useMemo(() => {
    if (!state) return []
    const query = state.query.toLocaleLowerCase()
    return items.filter((item) => !query || `${item.label} ${item.keywords}`.toLocaleLowerCase().includes(query))
  }, [items, state])

  const sync = useCallback(() => {
    if (!editor) return
    const match = slashMatch(editor)
    if (!match || match.range.from === dismissedAt.current) {
      if (!match) dismissedAt.current = null
      setState(null)
      return
    }
    const coords = editor.view.coordsAtPos(match.range.from)
    setState((previous) => {
      if (previous?.query !== match.query) setActiveIndex(0)
      return { ...match, top: coords.bottom + 6, left: coords.left }
    })
  }, [editor])

  useEffect(() => {
    if (!editor) return
    const close = () => setState(null)
    editor.on('update', sync)
    editor.on('selectionUpdate', sync)
    editor.on('blur', close)
    return () => {
      editor.off('update', sync)
      editor.off('selectionUpdate', sync)
      editor.off('blur', close)
    }
  }, [editor, sync])

  const select = useCallback(
    (item: SlashItem | undefined) => {
      if (!editor || !state || !item) return
      item.run(editor, state.range)
      setState(null)
    },
    [editor, state]
  )

  useEffect(() => {
    keyHandlerRef.current = (event) => {
      if (!state || visible.length === 0) return false
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActiveIndex((index) => (index + step + visible.length) % visible.length)
        return true
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        select(visible[activeIndex])
        return true
      }
      if (event.key === 'Escape') {
        dismissedAt.current = state.range.from
        setState(null)
        return true
      }
      return false
    }
    return () => {
      keyHandlerRef.current = null
    }
  }, [activeIndex, keyHandlerRef, select, state, visible])

  if (!state || visible.length === 0) return null

  return (
    <div
      role="listbox"
      aria-label={t('Blokken invoegen')}
      className="fixed z-50 max-h-80 w-60 overflow-y-auto rounded-lg border border-black/[0.07] bg-white p-1 shadow-raised"
      style={{ top: state.top, left: state.left }}
    >
      {visible.map((item, index) => {
        const Icon = item.icon
        return (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={index === activeIndex}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActiveIndex(index)}
            onClick={() => select(item)}
            className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-slate-800 text-sm outline-none ${index === activeIndex ? 'bg-slate-100' : ''}`}
          >
            <Icon className="size-4 shrink-0 text-slate-500" />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.shortcut ? (
              <kbd className="shrink-0 font-sans text-[11px] text-slate-400 tracking-wide">{item.shortcut}</kbd>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
