'use client'

import { useI18n } from '@internal/locales'
import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { twMerge } from 'tailwind-merge'
import { IconButton } from './IconButton'

export function CopyIcon({ ariaLabel, value, className }: { ariaLabel?: string; value: string; className?: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const attempt = useRef(0)
  const reset = useRef<number | undefined>(undefined)

  // biome-ignore lint/correctness/useExhaustiveDependencies: Changing the text invalidates any pending clipboard write.
  useEffect(() => {
    setCopied(false)
    return () => {
      attempt.current++
      window.clearTimeout(reset.current)
    }
  }, [value])

  async function copy() {
    const current = ++attempt.current
    window.clearTimeout(reset.current)
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      if (current !== attempt.current) return
      setCopied(false)
      toast.error(t('Kopiëren is niet gelukt. Probeer opnieuw.'), { id: 'copy-failed' })
      return
    }
    if (current !== attempt.current) return
    toast.dismiss('copy-failed')
    setCopied(true)
    reset.current = window.setTimeout(() => setCopied(false), 1000)
  }

  return (
    <IconButton
      size="compact"
      aria-label={copied ? t('Gekopieerd') : (ariaLabel ?? t('Kopiëren'))}
      className={twMerge(className, copied && 'opacity-100')}
      onClick={copy}
    >
      <span className="grid size-3.5 *:col-start-1 *:row-start-1 *:size-full motion-safe:*:transition-opacity motion-safe:*:duration-100">
        <Copy aria-hidden className={copied ? 'opacity-0' : 'opacity-100'} />
        <Check aria-hidden className={copied ? 'opacity-100' : 'opacity-0'} />
      </span>
      <span className="sr-only" role="status">
        {copied ? t('Gekopieerd') : ''}
      </span>
    </IconButton>
  )
}
