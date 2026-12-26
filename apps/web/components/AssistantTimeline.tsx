'use client'

import { useI18n } from '@internal/locales'
import { Button } from '@internal/ui/Button'
import { Spinner } from '@internal/ui/Spinner'
import type { AssistantConversation, AssistantMessage, AssistantTaskAction } from '@remember/shared'
import { Info as IconCircleInfo, Square as IconStop } from 'lucide-react'
import { memo, type RefObject, useEffect, useState } from 'react'
import { AssistantBriefingStatus } from './AssistantBriefing'
import { AssistantCodeBlock } from './AssistantCodeBlock'
import { AssistantCommandStatus } from './AssistantCommandControls'
import { AssistantProgress } from './AssistantProgress'
import { AssistantMarkdownLink, AssistantReferenceCard } from './AssistantReferenceCard'
import { AssistantSavedResults } from './AssistantSavedResults'
import { AssistantTaskStatus } from './AssistantTaskStatus'
import { remarkAssistantReferences } from './assistantReferences'
import { rehypeStreamingWords } from './assistantStreaming'
import { formatAssistantTimestamp } from './assistantTimestamp'
import { MarkdownContent } from './MarkdownContent'
import { wikiPageHref } from './wikiRoutes'

export interface TimelineActions {
  retry(id: string): void
  stopCommand(id: string): void
  controlTask(action: AssistantTaskAction, command: 'check' | 'stop' | 'cancel'): void
  retainControlFocus(element: HTMLElement, messageId?: string): void
  setConversation(value: AssistantConversation): void
}

interface TimelineProps {
  conversation: AssistantConversation
  actions: RefObject<TimelineActions>
  reviewId?: string
  stoppingId: string | null
  commandError: { messageId: string; message: string } | null
  taskError: { actionId: string; message: string } | null
  taskPending: boolean
  pending: boolean
  busy: boolean
  hostBusy: boolean
}

export const AssistantTimeline = memo(function AssistantTimeline({
  conversation,
  actions,
  reviewId,
  stoppingId,
  commandError,
  taskError,
  taskPending,
  pending,
  busy,
  hostBusy,
}: TimelineProps) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const refreshClock = () => setNow(Date.now())
    refreshClock()
    const timer = window.setInterval(refreshClock, 60_000)
    window.addEventListener('focus', refreshClock)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshClock)
    }
  }, [])

  return conversation.messages.map((message, index) => {
    const previous = conversation.messages[index - 1]
    const hostJob = conversation.hostJob?.messageId === message.id ? conversation.hostJob : undefined
    const divider =
      previous &&
      ((previous.role === 'assistant' && message.role === 'assistant') ||
        new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString())
    const recovery = Boolean(conversation.remoteRecoveryRequired && message.id === conversation.remoteRecoveryMessageId)
    return (
      <AssistantMessageView
        key={message.id}
        message={message}
        actions={actions}
        dividerTime={divider ? now : undefined}
        hostJob={hostJob}
        hasCurrentReview={reviewId === message.id}
        sharedTaskChat={conversation.sharedTaskChat}
        unifiedCommand={conversation.commandMode?.unified}
        commandPending={Boolean(message.command && pending)}
        stopping={stoppingId === message.id}
        commandError={commandError?.messageId === message.id ? commandError.message : undefined}
        taskPending={Boolean(message.taskAction && taskPending)}
        taskError={taskError?.actionId === message.taskAction?.actionId ? taskError?.message : undefined}
        recovery={recovery}
        busy={hostJob ? hostBusy : recovery && busy}
      />
    )
  })
})

export function UserMessage({ id, text }: { id: string; text: string }) {
  return (
    <div
      data-assistant-user-message={id}
      className="ml-auto w-fit max-w-[88%] whitespace-pre-wrap wrap-anywhere rounded-[1.125rem] bg-slate-100 px-4 py-2.5 text-slate-900 text-ui leading-[1.4rem]"
    >
      {text}
    </div>
  )
}

const AssistantAnswer = memo(function AssistantAnswer({
  text,
  results,
  initiative,
  status,
}: Pick<AssistantMessage, 'text' | 'results' | 'initiative' | 'status'>) {
  const animateWords = status === 'streaming'
  return (
    <MarkdownContent
      rehypePlugins={[[rehypeStreamingWords, { enabled: animateWords }]]}
      components={{ pre: AssistantCodeBlock, a: AssistantMarkdownLink }}
      remarkPlugins={[
        [
          remarkAssistantReferences,
          {
            exclude: [
              ...(results?.map((result) => wikiPageHref(result.spaceId, result.slug)) ?? []),
              ...(initiative?.taskIds?.map((id) => `/inbox/?item=${encodeURIComponent(id)}`) ?? []),
            ],
          },
        ],
      ]}
      className="break-words leading-[1.4rem] [overflow-wrap:anywhere] [&_hr]:border-t-[0.5px] [&_hr]:border-slate-200"
    >
      {text}
    </MarkdownContent>
  )
})

const AssistantMessageView = memo(function AssistantMessageView({
  message,
  dividerTime,
  actions,
  hostJob,
  hasCurrentReview,
  recovery,
  busy,
  taskPending,
  taskError,
  sharedTaskChat,
  unifiedCommand,
  commandPending,
  commandError,
  stopping,
}: {
  message: AssistantMessage
  dividerTime?: number
  actions: RefObject<TimelineActions>
  hostJob?: AssistantConversation['hostJob']
  hasCurrentReview: boolean
  recovery: boolean
  busy: boolean
  taskPending: boolean
  taskError?: string
  sharedTaskChat?: boolean
  unifiedCommand?: boolean
  commandPending: boolean
  commandError?: string
  stopping: boolean
}) {
  const { t, dateLocale } = useI18n()
  const divider =
    dividerTime !== undefined ? (
      <div className="mb-6 flex items-center gap-3 text-slate-400 text-xs" data-assistant-message-divider>
        <span aria-hidden="true" className="h-[0.5px] flex-1 bg-slate-200" />
        <time
          dateTime={new Date(message.createdAt).toISOString()}
          title={new Date(message.createdAt).toLocaleString(dateLocale)}
          className="shrink-0 tabular-nums"
        >
          {formatAssistantTimestamp(message.createdAt, dateLocale, dividerTime)}
        </time>
        <span aria-hidden="true" className="h-[0.5px] flex-1 bg-slate-200" />
      </div>
    ) : null
  if (message.role === 'user')
    return (
      <>
        {divider}
        <UserMessage id={message.id} text={message.text} />
      </>
    )

  const incomplete = ['failed', 'cancelled', 'interrupted'].includes(message.status)
  const waitExpired = message.status === 'cancelled' && message.error === 'assistant-host-request-expired'
  const contextChanged = message.status === 'cancelled' && message.error === 'assistant-host-context-invalidated'
  const retiredRemote = message.error?.startsWith('assistant-remote-retired') === true
  const retiredUnknown = retiredRemote && message.status !== 'cancelled'
  const status = retiredUnknown
    ? t('Eerdere externe opdracht. Uitkomst onbekend; niet opnieuw gestart.')
    : waitExpired
      ? t('Gestopt: wachttijd verlopen.')
      : contextChanged
        ? t('Gestopt: informatie of toegang gewijzigd.')
        : recovery || message.error?.startsWith('codex-remote-')
          ? t('De opdracht op je agentcomputer moet opnieuw worden gecontroleerd.')
          : message.status === 'cancelled'
            ? t('Gestopt')
            : null
  return (
    <article
      aria-label={t('Antwoord van je agent')}
      data-assistant-message={message.id}
      className="group/message relative min-w-0 empty:hidden"
    >
      {divider}
      {message.error === 'assistant-proactive-source-unavailable' ? (
        <p className="text-slate-500 text-sm">{t('De bron is niet meer beschikbaar.')}</p>
      ) : null}
      {!hostJob && !message.taskAction && !message.briefingAction ? (
        <AssistantProgress
          steps={message.steps}
          active={
            !stopping &&
            !hasCurrentReview &&
            (message.command
              ? ['reserved', 'dispatching', 'running'].includes(message.command.state) && !message.command.stopRequested
              : message.status === 'streaming')
          }
          startedAt={message.createdAt}
          hasResponse={Boolean(message.text)}
          label={
            stopping
              ? t('Stoppen…')
              : hasCurrentReview
                ? t('Wacht op je antwoord')
                : message.command?.state === 'reserved'
                  ? t('Klaargezet, nog niet gestart.')
                  : message.command?.state === 'dispatching'
                    ? t('Start nog niet bevestigd. Er wordt niets opnieuw gestart.')
                    : undefined
          }
        />
      ) : null}
      {message.text ? (
        <AssistantAnswer
          text={message.text}
          results={message.results}
          initiative={message.initiative}
          status={message.status}
        />
      ) : null}
      {message.initiative?.taskIds?.length ? (
        <div className="mt-3 flex flex-wrap">
          {[...new Set(message.initiative.taskIds)].map((id) => (
            <AssistantReferenceCard
              key={id}
              reference={{ kind: 'task', id, href: `/inbox/?item=${encodeURIComponent(id)}` }}
            >
              {t('Taak')}
            </AssistantReferenceCard>
          ))}
        </div>
      ) : null}
      <AssistantSavedResults results={message.results} label={t("Opgeslagen pagina's")} openLabel={t('Openen')} />
      {message.briefingAction ? (
        <AssistantBriefingStatus
          action={message.briefingAction}
          onChanged={(value) => actions.current.setConversation(value)}
        />
      ) : null}
      {message.command &&
      (!unifiedCommand ||
        !['reserved', 'dispatching', 'running'].includes(message.command.state) ||
        message.command.stopRequested) ? (
        <AssistantCommandStatus
          command={message.command}
          unified={unifiedCommand}
          pending={commandPending}
          error={commandError}
          onStop={() => actions.current.stopCommand(message.id)}
          onFocus={(element) => actions.current.retainControlFocus(element, message.id)}
        />
      ) : message.taskAction ? (
        <div>
          {sharedTaskChat ? <p className="mt-3 text-slate-500 text-xs">{t('Opdracht · agentcomputer')}</p> : null}
          <AssistantTaskStatus
            action={message.taskAction}
            hasCurrentReview={hasCurrentReview}
            pending={taskPending}
            error={taskError}
            onControl={(command) => {
              if (message.taskAction) actions.current.controlTask(message.taskAction, command)
            }}
            onFocus={(element) => actions.current.retainControlFocus(element)}
            t={t}
          />
        </div>
      ) : hostJob ? (
        <HostJobStatus
          hostJob={hostJob}
          messageError={message.error}
          hasCurrentReview={hasCurrentReview}
          busy={busy}
          onCheck={() => actions.current.retry(message.id)}
          onCheckFocus={(element) => actions.current.retainControlFocus(element)}
        />
      ) : null}
      {incomplete && status && !hostJob && !message.taskAction && !message.briefingAction && !message.command ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-slate-500 text-sm">
          {message.status === 'cancelled' ? (
            <IconStop className="size-3 shrink-0" aria-hidden="true" />
          ) : (
            <IconCircleInfo className="size-4 shrink-0" aria-hidden="true" />
          )}
          <span role="status">{status}</span>
          {recovery && !retiredRemote && !waitExpired && !contextChanged ? (
            <Button
              size="small"
              variant="text"
              color="secondary"
              disabled={busy}
              onClick={() => actions.current.retry(message.id)}
            >
              {t('Opnieuw proberen')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  )
})

function HostJobStatus({
  hostJob,
  messageError,
  hasCurrentReview,
  busy,
  onCheck,
  onCheckFocus,
}: {
  hostJob: NonNullable<AssistantConversation['hostJob']>
  messageError?: string | null
  hasCurrentReview: boolean
  busy: boolean
  onCheck: () => void
  onCheckFocus: (element: HTMLButtonElement) => void
}) {
  const { t } = useI18n()
  const { phase, connection, stopRequested, stopReason } = hostJob
  const resultNeedsCheck = phase === 'completed' && messageError === 'assistant-host-context-unavailable'
  if (phase === 'completed' && !resultNeedsCheck) return null
  const stopped = phase === 'stopped'
  const checking = !stopped && connection === 'connecting'
  const working = !stopped && connection === 'connected' && ['starting', 'running'].includes(phase)
  const showCheck = !stopped && (resultNeedsCheck || connection !== 'connected' || phase === 'recovery-required')
  let status = t('Werkt op je agentcomputer.')
  if (resultNeedsCheck) status = t('Resultaat nog niet gecontroleerd. De bronnen zijn tijdelijk niet beschikbaar.')
  else if (stopped)
    status =
      stopReason === 'request-expired'
        ? t('Gestopt: wachttijd verlopen.')
        : stopReason === 'context-invalidated'
          ? t('Gestopt: informatie of toegang gewijzigd.')
          : t('Gestopt')
  else if (stopReason === 'request-expired') status = t('Wachttijd verlopen. Stoppen is nog niet bevestigd.')
  else if (stopRequested && stopReason === 'context-invalidated')
    status = t('Informatie of toegang gewijzigd. Stoppen is nog niet bevestigd.')
  else if (stopRequested)
    status =
      connection === 'connected' && phase !== 'recovery-required' ? t('Stoppen…') : t('Stoppen is nog niet bevestigd.')
  else if (checking) status = t('Verbinding maken…')
  else if (phase === 'starting' && connection === 'disconnected')
    status = t('Start nog niet bevestigd. Er wordt niets opnieuw gestart.')
  else if (phase === 'recovery-required') status = t('De status van deze opdracht is nog niet bevestigd.')
  else if (connection === 'disconnected') status = t('Verbinding onderbroken. Status nog niet gecontroleerd.')
  else if (phase === 'waiting') status = hasCurrentReview ? t('Wacht op je akkoord.') : t('Wacht op Remember.')
  else if (phase === 'starting') status = t('Opdracht starten…')

  return (
    <div className="mt-3 flex min-h-5 flex-wrap items-center gap-2 text-slate-500 text-sm">
      <span role="status" className="flex min-w-0 items-center gap-2">
        {checking || working ? <Spinner size="xs" /> : null}
        <span>{status}</span>
      </span>
      {showCheck ? (
        <Button
          size="small"
          variant="text"
          color="secondary"
          className="pointer-coarse:min-h-11"
          disabled={busy || checking}
          onClick={onCheck}
          onFocus={(event) => onCheckFocus(event.currentTarget)}
        >
          {t('Status controleren')}
        </Button>
      ) : null}
    </div>
  )
}
