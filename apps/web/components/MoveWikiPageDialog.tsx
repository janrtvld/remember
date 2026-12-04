'use client'

import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { useI18n } from '@internal/locales'
import { WIKI_PAGE_CATEGORIES, type WikiPage, type WikiSpace } from '@remember/shared'
import { FileText as IconFileText, Folder as IconFolder } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { WikiSpaceGlyph } from './WikiSpaceBadge'
import { categoryForSlug, wikiCategories } from './wikiCategories'
import { wikiParentSlug } from './wikiHierarchy'

export type WikiMoveDestination = { spaceId: string; parentSlug?: string; category?: string }

type Option = WikiMoveDestination & { key: string; label: string; detail: string; kind: 'category' | 'page' }

/** Linear-style "Move to": filter, then pick a parent page or a category in this or another Space. */
export function MoveWikiPageDialog({
  page,
  space,
  spaces,
  pages,
  onClose,
  onMove,
}: {
  page: WikiPage | null
  space: WikiSpace
  spaces: WikiSpace[]
  pages: WikiPage[]
  onClose: () => void
  onMove: (destination: WikiMoveDestination) => Promise<void>
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!page) return
    setQuery('')
    setActive(0)
    setError(null)
  }, [page])

  const options = useMemo<Option[]>(() => {
    if (!page) return []
    const currentParent = wikiParentSlug(page.slug)
    const currentCategory = page.slug.split('/')[0]
    const categories = wikiCategories(pages).filter((category) =>
      (WIKI_PAGE_CATEGORIES as readonly string[]).includes(category.slug)
    )
    const here: Option[] = [
      ...categories
        .filter((category) => currentParent !== null || category.slug !== currentCategory)
        .map((category) => ({
          key: `${space.id}:${category.slug}`,
          spaceId: space.id,
          category: category.slug,
          label: t(category.label),
          detail: space.name,
          kind: 'category' as const,
        })),
      ...pages
        .filter(
          (candidate) =>
            candidate.slug !== page.slug &&
            !candidate.slug.startsWith(`${page.slug}/`) &&
            candidate.slug !== currentParent &&
            !['index', 'log'].includes(candidate.slug)
        )
        .sort((first, second) => first.title.localeCompare(second.title))
        .map((candidate) => {
          const category = categoryForSlug(candidate.slug, pages)
          return {
            key: `${space.id}:${candidate.slug}`,
            spaceId: space.id,
            parentSlug: candidate.slug,
            label: candidate.title,
            detail: category ? t(category.label) : space.name,
            kind: 'page' as const,
          }
        }),
    ]
    const elsewhere: Option[] = spaces
      .filter((candidate) => candidate.id !== space.id)
      .flatMap((candidate) =>
        WIKI_PAGE_CATEGORIES.map((category) => ({
          key: `${candidate.id}:${category}`,
          spaceId: candidate.id,
          category,
          label: t(wikiCategories([]).find((item) => item.slug === category)?.label ?? category),
          detail: candidate.name,
          kind: 'category' as const,
        }))
      )
    return [...here, ...elsewhere]
  }, [page, pages, space, spaces, t])

  const visible = useMemo(() => {
    const filter = query.trim().toLocaleLowerCase()
    return filter
      ? options.filter((option) => `${option.label} ${option.detail}`.toLocaleLowerCase().includes(filter))
      : options
  }, [options, query])

  async function choose(option: Option | undefined) {
    if (!option || busy) return
    setBusy(true)
    setError(null)
    try {
      await onMove(option)
    } catch (moveError) {
      setError(
        moveError instanceof Error && moveError.message.includes('wiki-move-into-itself')
          ? t('Een pagina kan niet in een eigen subpagina worden geplaatst.')
          : t('De pagina kon niet worden verplaatst.')
      )
    } finally {
      setBusy(false)
    }
  }

  const spaceById = new Map(spaces.map((candidate) => [candidate.id, candidate]))

  return (
    <Dialog open={Boolean(page)} onClose={busy ? () => undefined : onClose} className="app-no-drag relative z-50">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-modal-backdrop backdrop-blur-[1px] transition-opacity data-[closed]:opacity-0 motion-reduce:transition-none ease-[cubic-bezier(0.215,0.61,0.355,1)] data-[leave]:ease-out duration-(--modal-enter-duration) data-[leave]:duration-(--modal-exit-duration)"
      />
      <div className="fixed inset-0 flex items-start justify-center p-4 pt-[12vh]">
        <DialogPanel
          transition
          className="w-full max-w-md origin-top overflow-hidden rounded-xl bg-white shadow-raised transition-[opacity,scale] data-[closed]:scale-[0.98] data-[closed]:opacity-0 motion-reduce:transition-none ease-[cubic-bezier(0.215,0.61,0.355,1)] data-[leave]:ease-out duration-(--modal-enter-duration) data-[leave]:duration-(--modal-exit-duration)"
        >
          <DialogTitle className="sr-only">{t('{title} verplaatsen', { title: page?.title ?? '' })}</DialogTitle>
          <input
            // biome-ignore lint/a11y/noAutofocus: The dialog exists to type a destination.
            autoFocus
            value={query}
            role="combobox"
            aria-expanded="true"
            aria-controls="wiki-move-options"
            aria-activedescendant={visible[active] ? `wiki-move-${active}` : undefined}
            aria-label={t('Verplaatsen naar…')}
            placeholder={t('Verplaatsen naar…')}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const step = event.key === 'ArrowDown' ? 1 : -1
                setActive((index) => (visible.length ? (index + step + visible.length) % visible.length : 0))
              }
              if (event.key === 'Enter') {
                event.preventDefault()
                void choose(visible[active])
              }
            }}
            className="h-11 w-full border-slate-100 border-b bg-transparent px-4 text-slate-900 text-sm outline-none placeholder:text-slate-400"
          />
          <div
            id="wiki-move-options"
            role="listbox"
            aria-label={t('Bestemmingen')}
            className="max-h-80 overflow-y-auto p-1.5"
          >
            {visible.map((option, index) => {
              const Icon = option.kind === 'page' ? IconFileText : IconFolder
              const optionSpace = spaceById.get(option.spaceId)
              return (
                <button
                  key={option.key}
                  id={`wiki-move-${index}`}
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  tabIndex={-1}
                  disabled={busy}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => void choose(option)}
                  className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none disabled:cursor-wait ${index === active ? 'bg-slate-100' : ''}`}
                >
                  {option.spaceId !== space.id && optionSpace ? (
                    <WikiSpaceGlyph icon={optionSpace.icon} color={optionSpace.color} className="size-4 shrink-0" />
                  ) : (
                    <Icon className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                  )}
                  <span className="min-w-0 truncate text-slate-900">{option.label}</span>
                  <span className="ml-auto shrink-0 pl-3 text-slate-400 text-xs">{option.detail}</span>
                </button>
              )
            })}
            {visible.length === 0 ? <p className="px-2 py-2 text-slate-500 text-sm">{t('Geen bestemmingen')}</p> : null}
          </div>
          {error ? (
            <p className="border-slate-100 border-t px-4 py-2.5 text-danger-700 text-sm" role="alert">
              {error}
            </p>
          ) : null}
        </DialogPanel>
      </div>
    </Dialog>
  )
}
