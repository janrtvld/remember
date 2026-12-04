'use client'

import { useI18n } from '@internal/locales'
import { type Editor, useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  Bold as IconBold,
  Code as IconCode,
  Heading2 as IconHeading2,
  Italic as IconItalic,
  List as IconList,
  ListChecks as IconListChecks,
  Quote as IconQuote,
  Strikethrough as IconStrikethrough,
} from 'lucide-react'
import type { ComponentType } from 'react'

type ToolbarAction = {
  id: string
  label: string
  shortcut: string
  icon: ComponentType<{ className?: string }>
  active: (editor: Editor) => boolean
  run: (editor: Editor) => void
}

const ACTIONS: ToolbarAction[] = [
  {
    id: 'bold',
    label: 'Vet',
    shortcut: '⌘B',
    icon: IconBold,
    active: (e) => e.isActive('bold'),
    run: (e) => e.chain().focus().toggleBold().run(),
  },
  {
    id: 'italic',
    label: 'Cursief',
    shortcut: '⌘I',
    icon: IconItalic,
    active: (e) => e.isActive('italic'),
    run: (e) => e.chain().focus().toggleItalic().run(),
  },
  {
    id: 'strike',
    label: 'Doorhalen',
    shortcut: '⌘⇧S',
    icon: IconStrikethrough,
    active: (e) => e.isActive('strike'),
    run: (e) => e.chain().focus().toggleStrike().run(),
  },
  {
    id: 'code',
    label: 'Code',
    shortcut: '⌘E',
    icon: IconCode,
    active: (e) => e.isActive('code'),
    run: (e) => e.chain().focus().toggleCode().run(),
  },
  {
    id: 'heading',
    label: 'Kop',
    shortcut: '⌘⌥2',
    icon: IconHeading2,
    active: (e) => e.isActive('heading', { level: 2 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'bullet',
    label: 'Opsomming',
    shortcut: '⌘⇧8',
    icon: IconList,
    active: (e) => e.isActive('bulletList'),
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'checklist',
    label: 'Checklist',
    shortcut: '⌘⇧9',
    icon: IconListChecks,
    active: (e) => e.isActive('taskList'),
    run: (e) => e.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'quote',
    label: 'Citaat',
    shortcut: '⌘⇧B',
    icon: IconQuote,
    active: (e) => e.isActive('blockquote'),
    run: (e) => e.chain().focus().toggleBlockquote().run(),
  },
]

/** Compact formatting bar over a text selection, like Linear's document editor. */
export function WikiSelectionToolbar({ editor }: { editor: Editor }) {
  const { t } = useI18n()
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => Object.fromEntries(ACTIONS.map((action) => [action.id, action.active(current)])),
  })

  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ editor: current, state }) =>
        !state.selection.empty && current.isEditable && !current.isActive('codeBlock') && !current.isActive('table')
      }
      className="z-40 flex items-center gap-0.5 rounded-lg border border-black/[0.07] bg-white p-1 shadow-raised"
    >
      {ACTIONS.map((action, index) => {
        const Icon = action.icon
        return (
          <span key={action.id} className="contents">
            {index === 4 ? <span className="mx-0.5 h-4 w-px bg-slate-200" aria-hidden="true" /> : null}
            <button
              type="button"
              aria-label={t(action.label)}
              aria-pressed={active?.[action.id] ?? false}
              title={`${t(action.label)} ${action.shortcut}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => action.run(editor)}
              className={`flex size-7 items-center justify-center rounded-md outline-none transition-colors duration-150 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-400 ${active?.[action.id] ? 'bg-slate-100 text-slate-900' : 'text-slate-600'}`}
            >
              <Icon className="size-4" />
            </button>
          </span>
        )
      })}
    </BubbleMenu>
  )
}
