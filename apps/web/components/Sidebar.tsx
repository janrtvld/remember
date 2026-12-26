'use client'

import { useLocalBridge } from '@internal/context/LocalBridgeProvider'
import { readLocalStorageJson, writeLocalStorageJson } from '@internal/lib/localStorageJson'
import { useI18n } from '@internal/locales'
import { IconButton } from '@internal/ui/IconButton'
import { AgentIcon, MessagesSquareIcon, TerminalIcon } from '@internal/ui/LucideAnimated'
import { PendingLabel } from '@internal/ui/Spinner'
import type { UpdateState } from '@remember/shared'
import {
  CalendarDays as IconCalendarDays,
  ChevronDown as IconChevronDownSmall,
  TriangleAlert as IconExclamationTriangle,
  EyeOff as IconEyeSlash,
  Inbox as IconInbox,
  Search as IconMagnifyingGlass2,
  Plus as IconPlusSmall,
  Settings as IconSettingsGear2,
} from 'lucide-react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { twMerge } from 'tailwind-merge'
import { AssistantHistoryMenu } from './AssistantHistoryMenu'
import { Logo } from './Logo'
import { isConversationsPath, isWorkdaysPath } from './sidebarNavigation'
import { WikiSpaceGlyph } from './WikiSpaceBadge'
import { wikiHomeHref, wikiNewSpaceHref, wikiSpaceId } from './wikiRoutes'

const RememberSearchDialog = dynamic(
  () => import('./RememberSearchDialog').then((module) => module.RememberSearchDialog),
  { ssr: false }
)

const primaryTabs = [
  { href: '/inbox/', label: 'Taken', icon: IconInbox },
  { href: '/day/', label: 'Mijn dag', icon: IconCalendarDays },
  { href: '/conversations/', label: 'Gesprekken', icon: MessagesSquareIcon },
  { href: '/assistant/', label: 'Agent', icon: AgentIcon },
]

const settingsTabs = [
  { href: '/agent/', label: 'Agent', icon: TerminalIcon },
  { href: '/exclusions/', label: 'Privacy', icon: IconEyeSlash },
  { href: '/settings/', label: 'Instellingen', icon: IconSettingsGear2 },
]

type SidebarTab = (typeof primaryTabs)[number] | (typeof settingsTabs)[number]

export function Sidebar({ open, onHistoryCleared }: { open: boolean; onHistoryCleared: () => void }) {
  const { t } = useI18n()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const local = useLocalBridge()
  const [agentAttention, setAgentAttention] = useState({ unread: false, needsInput: false })
  useEffect(() => {
    let alive = true
    let received = false
    const unsubscribe = local.bridge?.onAssistantAttentionChanged?.((state) => {
      received = true
      if (alive) setAgentAttention(state)
    })
    void local.bridge
      ?.getAssistantAttention?.()
      .then((state) => {
        if (alive && !received) setAgentAttention(state)
      })
      .catch(() => {})
    return () => {
      alive = false
      unsubscribe?.()
    }
  }, [local.bridge])
  const [searchOpen, setSearchOpen] = useState(false)
  const spaces = local.wikiOverview?.spaces ?? []
  const [spaceOrderAnnouncement, setSpaceOrderAnnouncement] = useState('')
  const suppressSpaceClick = useRef(false)
  const spaceDrag = useRef<{
    pointerId: number
    startY: number
    from: number
    to: number
    step: number
    rows: HTMLAnchorElement[]
  } | null>(null)
  const hasActionableUpdate = local.update.status === 'downloaded'
  const agentNeedsReconnect = [local.settings?.defaultAgentProvider, local.settings?.dayAnalysisProvider].some(
    (provider) => provider && local.state?.agents[provider] === 'signed-out'
  )
  const activeWikiSpaceId = pathname.startsWith('/wiki/') ? wikiSpaceId(searchParams.get('space')) : null

  const cancelSpaceDrag = useCallback(() => {
    const drag = spaceDrag.current
    if (!drag) return
    spaceDrag.current = null
    for (const row of drag.rows) {
      row.style.removeProperty('translate')
      delete row.dataset.dragging
    }
    const source = drag.rows[drag.from]
    if (source.hasPointerCapture(drag.pointerId)) source.releasePointerCapture(drag.pointerId)
  }, [])

  useEffect(() => {
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') cancelSpaceDrag()
    }
    window.addEventListener('keydown', handleEscape)
    window.addEventListener('blur', cancelSpaceDrag)
    return () => {
      cancelSpaceDrag()
      window.removeEventListener('keydown', handleEscape)
      window.removeEventListener('blur', cancelSpaceDrag)
    }
  }, [cancelSpaceDrag])

  useEffect(() => {
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      if (!(event.metaKey || event.ctrlKey) || event.key.toLocaleLowerCase() !== 'k') return
      event.preventDefault()
      if (searchOpen) return
      setSearchOpen(true)
    }

    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [searchOpen])

  function moveSpace(from: number, to: number) {
    if (from === to) return
    const next = [...spaces]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    void local
      .reorderWikiSpaces({ spaceIds: next.map((space) => space.id) })
      .then(() => {
        setSpaceOrderAnnouncement(
          t('{name} verplaatst naar positie {position} van {count}.', {
            name: moved.name,
            position: to + 1,
            count: next.length,
          })
        )
      })
      .catch(() => setSpaceOrderAnnouncement(t('De volgorde kon niet worden opgeslagen.')))
  }

  function handleSpacePointerDown(event: PointerEvent<HTMLAnchorElement>) {
    if (!event.isPrimary || event.button !== 0) return
    suppressSpaceClick.current = false
    if (spaces.length < 2) return
    const source = event.currentTarget
    const rows = Array.from(source.parentElement?.querySelectorAll<HTMLAnchorElement>('[data-space-row]') ?? [])
    const from = rows.indexOf(source)
    if (from < 0 || rows.length !== spaces.length) return
    // Measure the uniform row spacing once. Don't move the captured DOM node until release.
    const step = rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top
    if (step <= 0) return
    spaceDrag.current = { pointerId: event.pointerId, startY: event.clientY, from, to: from, step, rows }
    source.setPointerCapture(event.pointerId)
  }

  function handleSpacePointerMove(event: PointerEvent<HTMLAnchorElement>) {
    const drag = spaceDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const { from, step, rows } = drag
    const delta = event.clientY - drag.startY
    if (!suppressSpaceClick.current && Math.abs(delta) < 4) return
    event.preventDefault()
    if (!suppressSpaceClick.current) {
      suppressSpaceClick.current = true
      rows[from].dataset.dragging = 'true'
    }
    const offset = Math.max(-from * step, Math.min(delta, (rows.length - 1 - from) * step))
    const source = rows[from]
    source.style.translate = `0 ${offset}px`
    const to = from + Math.round(offset / step)
    if (to === drag.to) return
    drag.to = to
    rows.forEach((row, index) => {
      if (index === from) return
      const displaced = index >= Math.min(from, to) && index <= Math.max(from, to)
      row.style.translate = displaced ? `0 ${to > from ? -step : step}px` : ''
    })
  }

  function handleSpacePointerUp(event: PointerEvent<HTMLAnchorElement>) {
    const drag = spaceDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    cancelSpaceDrag()
    if (drag.rows.every((row, i) => row.dataset.spaceRow === spaces[i]?.id) && spaces.length === drag.rows.length)
      moveSpace(drag.from, drag.to)
  }

  function handleSpaceKeyDown(event: KeyboardEvent<HTMLAnchorElement>, spaceId: string) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    cancelSpaceDrag()
    const currentIndex = spaces.findIndex((space) => space.id === spaceId)
    const targetIndex = currentIndex + (event.key === 'ArrowUp' ? -1 : 1)
    if (currentIndex < 0) return
    if (targetIndex < 0 || targetIndex >= spaces.length) {
      const name = spaces[currentIndex]?.name ?? t('Space')
      setSpaceOrderAnnouncement(
        event.key === 'ArrowUp' ? t('{name} staat al bovenaan.', { name }) : t('{name} staat al onderaan.', { name })
      )
      return
    }
    moveSpace(currentIndex, targetIndex)
  }

  return (
    <aside
      id="dashboard-sidebar"
      aria-hidden={!open}
      className={
        open ? 'app-drag hidden h-full w-[220px] shrink-0 select-none flex-col px-2 pt-[38px] pb-3 sm:flex' : 'hidden'
      }
    >
      <div className="app-drag flex pl-2.5 h-9 w-full items-center justify-between gap-2">
        <div className="flex min-w-0">
          <Logo wordmark />
        </div>
        <IconButton
          onClick={() => setSearchOpen(true)}
          className="app-no-drag text-slate-500"
          aria-label={t('Zoeken')}
          aria-keyshortcuts="Meta+K Control+K"
          title={t('Zoeken (⌘K)')}
        >
          <IconMagnifyingGlass2 className="pointer-events-none size-4" aria-hidden="true" />
        </IconButton>
      </div>

      <nav
        aria-label={t('Hoofdnavigatie')}
        className="custom-scrollbar custom-scrollbar-auto-gutter mt-1 flex min-h-0 w-full flex-1 flex-col overflow-y-auto app-no-drag gap-[1.5px]"
      >
        {primaryTabs.map((tab) => {
          const active =
            tab.href === '/day/'
              ? isWorkdaysPath(pathname)
              : tab.href === '/conversations/'
                ? isConversationsPath(pathname)
                : pathname.startsWith(tab.href)
          return (
            <NavItem
              key={tab.href}
              tab={tab}
              active={active}
              onHistoryCleared={tab.href === '/assistant/' ? onHistoryCleared : undefined}
              notice={
                tab.href === '/assistant/' && (agentAttention.unread || agentAttention.needsInput)
                  ? t(agentAttention.needsInput ? 'Wacht op je antwoord' : 'Ongelezen')
                  : undefined
              }
            />
          )
        })}
        <SidebarGroup
          id="spaces"
          label={t('Spaces')}
          action={{
            label: t('Nieuwe space maken'),
            href: wikiNewSpaceHref(activeWikiSpaceId ?? local.activeWikiSpaceId),
          }}
        >
          <span id="space-reorder-instructions" className="sr-only">
            {t('Sleep een space om de volgorde te wijzigen. Gebruik Option en de pijltoetsen als alternatief.')}
          </span>
          <span className="sr-only" aria-live="polite">
            {spaceOrderAnnouncement}
          </span>
          {spaces.map((space) => (
            <Link
              key={space.id}
              data-space-row={space.id}
              href={wikiHomeHref(space.id)}
              draggable={false}
              aria-describedby="space-reorder-instructions"
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
              aria-current={space.id === activeWikiSpaceId ? 'page' : undefined}
              title={space.name}
              onPointerDown={handleSpacePointerDown}
              onPointerMove={handleSpacePointerMove}
              onPointerUp={handleSpacePointerUp}
              onPointerCancel={cancelSpaceDrag}
              onLostPointerCapture={cancelSpaceDrag}
              onKeyDown={(event) => handleSpaceKeyDown(event, space.id)}
              onClick={(event) => {
                if (event.detail > 0 && suppressSpaceClick.current) event.preventDefault()
              }}
              className={twMerge(
                'group app-no-drag flex h-8 w-full shrink-0 touch-none pointer-coarse:min-h-11 select-none items-center gap-1.5 rounded-lg pr-3 pl-[9px] text-left outline-none transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 motion-reduce:transition-none',
                space.id === activeWikiSpaceId
                  ? 'bg-slate-200/60 text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                'data-dragging:relative data-dragging:z-10 data-dragging:cursor-grabbing data-dragging:bg-white data-dragging:shadow-raised data-dragging:transition-none'
              )}
            >
              <span className="flex size-[16px] shrink-0 items-center justify-center">
                <WikiSpaceGlyph icon={space.icon} color={space.color} className="size-[16px]" />
              </span>
              <span className="min-w-0 truncate font-medium text-ui">{space.name}</span>
            </Link>
          ))}
        </SidebarGroup>
        <SidebarGroup id="settings" label={t('Instellingen')}>
          {settingsTabs.map((tab) => (
            <NavItem
              key={tab.href}
              tab={tab}
              active={pathname.startsWith(tab.href)}
              warning={tab.href === '/agent/' && agentNeedsReconnect ? t('Agent opnieuw verbinden') : undefined}
            />
          ))}
        </SidebarGroup>
      </nav>
      {hasActionableUpdate ? (
        <div className="app-no-drag flex w-full px-1 pt-3">
          <SidebarUpdateButton update={local.update} />
        </div>
      ) : null}
      {searchOpen ? <RememberSearchDialog onClose={() => setSearchOpen(false)} /> : null}
    </aside>
  )
}

function SidebarGroup({
  id,
  label,
  action,
  children,
}: {
  id: 'spaces' | 'settings'
  label: string
  action?: { label: string; href: string }
  children: ReactNode
}) {
  const panelId = useId()
  const storageKey = `remember.sidebar.group.${id}.open`
  const [open, setOpen] = useState(true)

  useEffect(() => {
    const saved = readLocalStorageJson(storageKey)
    setOpen(typeof saved === 'boolean' ? saved : true)
  }, [storageKey])

  function toggleOpen() {
    const nextOpen = !open
    setOpen(nextOpen)
    writeLocalStorageJson(storageKey, nextOpen)
  }

  return (
    <div className="mt-3 flex w-full flex-col gap-1">
      <div className="group/sidebar-header flex h-7 w-full items-center rounded-lg transition-colors duration-150 hover:bg-slate-100 motion-reduce:transition-none">
        <button
          type="button"
          onClick={toggleOpen}
          aria-controls={panelId}
          aria-expanded={open}
          className="group flex h-full min-w-0 flex-1 items-center gap-1 rounded-lg px-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500"
        >
          <span className="min-w-0 truncate font-medium text-slate-500 text-[11px]">{label}</span>
          <IconChevronDownSmall
            className={twMerge(
              'size-3.5 shrink-0 text-slate-500 transition-transform duration-150 ease-out motion-reduce:transition-none',
              open ? 'rotate-0' : '-rotate-90'
            )}
            aria-hidden="true"
          />
        </button>
        {action ? (
          <Link
            href={action.href}
            aria-label={action.label}
            title={action.label}
            className="relative flex size-7 shrink-0 items-center justify-center rounded-md text-slate-500 outline-none transition-[color,scale] duration-150 hover:bg-slate-200/60 hover:text-slate-800 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 motion-safe:active:scale-[0.96] motion-reduce:transition-none"
          >
            <IconPlusSmall className="size-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      <div id={panelId} hidden={!open} className={open ? 'flex w-full flex-col gap-[1.5px]' : 'hidden'}>
        {open ? children : null}
      </div>
    </div>
  )
}

function NavItem({
  tab,
  active,
  warning,
  notice,
  onHistoryCleared,
}: {
  onHistoryCleared?: () => void
  tab: SidebarTab
  active: boolean
  warning?: string
  notice?: string
}) {
  const Icon = tab.icon
  const { t } = useI18n()
  const label = t(tab.label)

  const link = (trigger?: ComponentPropsWithRef<'a'>) => (
    <Link
      {...trigger}
      href={tab.href}
      aria-current={active ? 'page' : undefined}
      aria-label={warning || notice ? `${label}: ${warning ?? notice}` : label}
      title={warning ?? notice ?? label}
      className={twMerge(
        'group flex h-8 shrink-0 select-none items-center gap-1.5 rounded-lg outline-none transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500 motion-reduce:transition-none',
        active ? 'bg-slate-200/60 text-slate-900' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
        'w-full pr-1.5 pl-[9px]'
      )}
    >
      <span className="flex size-[16px] shrink-0 items-center justify-center">
        <Icon className="size-[16px] shrink-0" />
      </span>
      <span className="min-w-0 truncate font-medium text-ui">{label}</span>
      {notice ? <span aria-hidden="true" className="ml-auto mr-1 size-2 shrink-0 rounded-full bg-blue-700" /> : null}
      {warning ? (
        <IconExclamationTriangle className="ml-auto size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
      ) : null}
    </Link>
  )
  return onHistoryCleared ? <AssistantHistoryMenu onCleared={onHistoryCleared}>{link}</AssistantHistoryMenu> : link()
}

function SidebarUpdateButton({ update }: { update: UpdateState }) {
  const local = useLocalBridge()
  const { t } = useI18n()
  const restartLabel = t('Herstart om update{version} te installeren', {
    version: update.version ? ` ${update.version}` : '',
  })

  return (
    <button
      type="button"
      onClick={() => void local.restartToUpdate()}
      disabled={local.updateRestartPending}
      aria-busy={local.updateRestartPending}
      aria-label={restartLabel}
      title={restartLabel}
      className="inline-flex items-center rounded-full bg-blue-700 px-2 py-0.5 text-xs font-medium text-on-brand outline-none transition-[opacity,scale] duration-150 ease-out hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 motion-safe:enabled:active:scale-[0.98] disabled:cursor-wait disabled:opacity-90 motion-reduce:transition-none"
    >
      <PendingLabel pending={local.updateRestartPending}>{t('Update')}</PendingLabel>
    </button>
  )
}
