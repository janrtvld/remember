'use client'

import { useI18n } from '@internal/locales'
import type { Editor } from '@tiptap/react'
import { useEffect, useState } from 'react'

type OutlineHeading = { pos: number; level: number; text: string }

function readHeadings(editor: Editor) {
  const headings: OutlineHeading[] = []
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading' && node.textContent.trim())
      headings.push({ pos, level: node.attrs.level as number, text: node.textContent.trim() })
    return node.type.name !== 'heading'
  })
  return headings
}

function scrollParent(element: HTMLElement | null): HTMLElement | null {
  for (let current = element?.parentElement; current; current = current.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(current).overflowY)) return current
  }
  return null
}

/** Linear-style table of contents: quiet dashes in the gutter that expand into heading links on hover or focus. */
export function WikiOutline({ editor }: { editor: Editor | null }) {
  const { t } = useI18n()
  const [headings, setHeadings] = useState<OutlineHeading[]>([])
  const [active, setActive] = useState(0)

  useEffect(() => {
    if (!editor) return
    const update = () => setHeadings(readHeadings(editor))
    update()
    editor.on('update', update)
    return () => {
      editor.off('update', update)
    }
  }, [editor])

  useEffect(() => {
    if (!editor || headings.length < 2) return
    const container = scrollParent(editor.view.dom)
    if (!container) return
    const track = () => {
      const top = container.getBoundingClientRect().top + 96
      let current = 0
      headings.forEach((heading, index) => {
        const element = editor.view.nodeDOM(heading.pos)
        if (element instanceof HTMLElement && element.getBoundingClientRect().top <= top) current = index
      })
      setActive(current)
    }
    track()
    container.addEventListener('scroll', track, { passive: true })
    return () => container.removeEventListener('scroll', track)
  }, [editor, headings])

  if (!editor || headings.length < 2) return null

  function jump(heading: OutlineHeading) {
    const element = editor?.view.nodeDOM(heading.pos)
    if (element instanceof HTMLElement) element.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  return (
    <nav
      aria-label={t('Inhoud')}
      className="group/outline absolute top-0 left-0 z-30 hidden h-full w-10 lg:block print:hidden"
    >
      <div className="sticky top-24">
        <ul className="grid gap-2 py-2 pl-3 transition-opacity duration-150 group-focus-within/outline:opacity-0 group-hover/outline:opacity-0">
          {headings.map((heading, index) => (
            <li
              key={heading.pos}
              aria-hidden="true"
              className={`h-0.5 rounded-full ${index === active ? 'bg-slate-600' : 'bg-slate-300'}`}
              style={{ width: `${Math.max(6, 16 - (heading.level - 1) * 4)}px` }}
            />
          ))}
        </ul>
        <ul className="pointer-events-none absolute top-0 left-1 grid w-56 gap-0.5 rounded-lg border border-black/[0.07] bg-white p-1.5 opacity-0 shadow-raised transition-opacity duration-150 ease-out group-focus-within/outline:pointer-events-auto group-focus-within/outline:opacity-100 group-hover/outline:pointer-events-auto group-hover/outline:opacity-100 motion-reduce:transition-none">
          {headings.map((heading, index) => (
            <li key={heading.pos}>
              <button
                type="button"
                onClick={() => jump(heading)}
                className={`flex w-full min-w-0 rounded-md py-1 pr-2 text-left text-xs outline-none transition-colors duration-150 hover:bg-slate-100 focus-visible:bg-slate-100 ${index === active ? 'font-medium text-slate-900' : 'text-slate-600'}`}
                style={{ paddingLeft: `${8 + (heading.level - 1) * 10}px` }}
              >
                <span className="truncate">{heading.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}
