'use client'

import { CopyIcon } from '@internal/ui/CopyIcon'
import { isValidElement, type ReactNode } from 'react'

export function AssistantCodeBlock({ children }: { children?: ReactNode }) {
  const code = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children : null
  const language = code?.props.className?.replace(/^language-/, '')
  const text = typeof code?.props.children === 'string' ? code.props.children : ''
  return (
    <div className="not-prose my-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex min-h-10 items-center justify-between px-3 text-slate-500 text-sm">
        <span>{language}</span>
        {text ? <CopyIcon value={text} /> : null}
      </div>
      <pre className="m-0 overflow-x-auto bg-transparent px-3 pb-4 font-mono text-sm text-slate-900 leading-6 [&_code]:bg-transparent [&_code]:p-0 [&_code]:font-normal [&_code]:text-inherit">
        {children}
      </pre>
    </div>
  )
}
