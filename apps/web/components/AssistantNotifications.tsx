import { useI18n } from '@internal/locales'
import type { AssistantConversation } from '@remember/shared'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { toast } from 'sonner'

const errorId = 'agent-error'
const replyFailureId = 'agent-reply-failure'

export function AssistantNotifications({
  conversation,
  error,
  retry,
}: {
  conversation: AssistantConversation | null
  error: string
  retry?: () => void
}) {
  const { t } = useI18n()
  const retryRef = useRef(retry)
  const canRetry = Boolean(retry)
  useLayoutEffect(() => {
    retryRef.current = retry
  }, [retry])

  useEffect(() => {
    if (!error) return
    toast.error(error, {
      id: errorId,
      duration: canRetry ? Infinity : 5000,
      dismissible: !canRetry,
      action: canRetry
        ? {
            label: t('Opnieuw proberen'),
            onClick: (event) => {
              event.preventDefault()
              retryRef.current?.()
            },
          }
        : undefined,
    })
    return () => {
      toast.dismiss(errorId)
    }
  }, [canRetry, error, t])

  // Only announce a new failure. Opening the tab or paging back must not replay old errors.
  const previous = useRef<AssistantConversation | null>(null)
  useEffect(() => {
    const before = previous.current
    previous.current = conversation
    const reply = conversation?.messages.at(-1)
    const last = before?.messages.at(-1)
    if (last?.status === 'failed' && (reply?.id !== last.id || error)) toast.dismiss(replyFailureId)
    if (
      !reply ||
      !before ||
      error ||
      reply.role !== 'assistant' ||
      reply.status !== 'failed' ||
      reply.taskAction ||
      reply.command ||
      reply.briefingAction ||
      reply.error?.startsWith('codex-remote-') ||
      reply.error?.startsWith('assistant-remote-retired') ||
      reply.error === 'assistant-proactive-source-unavailable' ||
      conversation?.hostJob?.messageId === reply.id
    )
      return
    if (reply.id === last?.id && last.status === 'failed') return
    toast.error(t('De agent kon dit antwoord niet afronden.'), { id: replyFailureId })
  }, [conversation, error, t])

  useEffect(
    () => () => {
      toast.dismiss(replyFailureId)
    },
    []
  )

  return null
}
