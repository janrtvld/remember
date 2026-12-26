import { useI18n } from '@internal/locales'
import type { AssistantConversation, RememberBridge } from '@remember/shared'
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { reconcileAssistantConversation } from './assistantConversation'
import { coalesceRefresh } from './localDataRefresh'

export function useAssistantConversation(
  bridge: RememberBridge | null,
  scroll: RefObject<HTMLDivElement | null>,
  content: RefObject<HTMLDivElement | null>
) {
  const { t } = useI18n()
  const [conversation, replaceConversation] = useState<AssistantConversation | null>(null)
  const setConversation = useCallback((value: AssistantConversation) => {
    replaceConversation((previous) => reconcileAssistantConversation(previous, value))
  }, [])
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const [earlierError, setEarlierError] = useState(false)
  const earlierRead = useRef(false)
  const historyAnchor = useRef<{ element: HTMLElement; top: number } | null>(null)
  const conversationRead = useRef(0)
  const [revision, setRevision] = useState(0)
  const [loadError, setLoadError] = useState('')

  // The bridge sends invalidations. Keep one read in flight and batch bursts before paint.
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retrying opens a fresh subscription and read.
  useEffect(() => {
    if (!bridge) return
    let alive = true
    let frame: number | null = null
    const refresh = coalesceRefresh(async () => {
      if (!alive) return
      const current = ++conversationRead.current
      try {
        const value = await bridge.getAssistantConversation()
        if (alive && current === conversationRead.current) {
          setConversation(value)
          setLoadError('')
        }
      } catch {
        if (alive && current === conversationRead.current) setLoadError(t('Het gesprek kon niet worden geladen.'))
      }
    })
    const unsubscribe = bridge.onAssistantChanged(() => {
      if (frame !== null) return
      frame = requestAnimationFrame(() => {
        frame = null
        void refresh()
      })
    })
    void refresh()
    return () => {
      alive = false
      unsubscribe()
      if (frame !== null) cancelAnimationFrame(frame)
    }
  }, [bridge, revision, setConversation, t])

  const loadEarlier = useCallback(async () => {
    const viewport = scroll.current
    const firstId = conversation?.messages[0]?.id
    if (!bridge || !viewport || !firstId || !conversation?.hasEarlier || earlierRead.current) return
    earlierRead.current = true
    setLoadingEarlier(true)
    setEarlierError(false)
    try {
      const older = await bridge.getAssistantConversation(firstId)
      const element = content.current?.querySelector<HTMLElement>(
        '[data-assistant-user-message], [data-assistant-message]'
      )
      if (element) historyAnchor.current = { element, top: element.getBoundingClientRect().top }
      replaceConversation((current) => {
        if (!current || current.messages[0]?.id !== firstId) return current
        const ids = new Set(current.messages.map((message) => message.id))
        return {
          ...current,
          hasEarlier: older.hasEarlier,
          messages: [...older.messages.filter((message) => !ids.has(message.id)), ...current.messages],
        }
      })
    } catch {
      setEarlierError(true)
    } finally {
      earlierRead.current = false
      setLoadingEarlier(false)
    }
  }, [bridge, conversation, scroll, content])

  useLayoutEffect(() => {
    const anchor = historyAnchor.current
    if (anchor && scroll.current) {
      scroll.current.scrollTop += anchor.element.getBoundingClientRect().top - anchor.top
      historyAnchor.current = null
    }
  })

  return {
    conversation,
    setConversation,
    conversationRead,
    loadError,
    loadEarlier,
    loadingEarlier,
    earlierError,
    reload: () => setRevision((value) => value + 1),
  }
}
