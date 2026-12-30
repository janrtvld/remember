import { animate } from 'motion'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'

const bottomThreshold = 48

export function isNearLatest(viewport: HTMLElement) {
  return viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop < bottomThreshold
}

/** Follow new content until the reader scrolls back. Only deliberate jumps animate. */
export function useAssistantScroll() {
  const scroll = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const footer = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const animateNext = useRef(false)
  const animation = useRef<ReturnType<typeof animate> | null>(null)
  const [awayFromBottom, setAwayFromBottom] = useState(false)

  const align = useCallback(() => {
    const viewport = scroll.current
    if (!viewport || !following.current || !viewport.clientHeight) return
    const end = viewport.scrollHeight - viewport.clientHeight
    const smooth = animateNext.current || animation.current !== null
    animateNext.current = false
    animation.current?.stop()
    animation.current = null
    if (
      smooth &&
      Math.abs(viewport.scrollTop - end) > 1 &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      animation.current = animate(viewport.scrollTop, end, {
        type: 'spring',
        bounce: 0,
        duration: 0.32,
        onUpdate: (top) => {
          viewport.scrollTop = top
        },
        onComplete: () => {
          animation.current = null
        },
      })
    } else {
      viewport.scrollTop = end
    }
  }, [])

  useLayoutEffect(() => {
    const viewport = scroll.current
    const messages = content.current
    if (!viewport || !messages) return
    const observer = new ResizeObserver(align)
    observer.observe(viewport)
    observer.observe(messages)
    if (footer.current) observer.observe(footer.current)
    return () => {
      observer.disconnect()
      animation.current?.stop()
      animation.current = null
    }
  }, [align])

  const followNext = useCallback(() => {
    following.current = true
    animateNext.current = true
    setAwayFromBottom(false)
  }, [])

  function interrupt() {
    animateNext.current = false
    animation.current?.stop()
    animation.current = null
  }

  function onScroll(viewport: HTMLElement) {
    if (animation.current) return
    following.current = isNearLatest(viewport)
    setAwayFromBottom(!following.current)
  }

  return { scroll, content, footer, awayFromBottom, onScroll, interrupt, followNext, align }
}
