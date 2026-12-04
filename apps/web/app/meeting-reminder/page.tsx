'use client'

import { Button } from '@internal/ui/Button'
import type { MeetingReminderAction, MeetingReminderState } from '@remember/shared'
import { resolveInterfaceLocale } from '@remember/shared'
import { X as IconCross, Video as IconVideo } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useState } from 'react'

function previewState(): MeetingReminderState {
  const params = new URLSearchParams(window.location.search)
  return {
    kind: params.get('kind') === 'ended' ? 'ended' : 'detected',
    appName: params.get('app') ?? 'Zoom',
    bundleId: params.get('bundleId') ?? 'us.zoom.xos',
    icon: null,
    locale: resolveInterfaceLocale(params.get('locale') === 'en' ? 'en' : 'nl', navigator.language),
    autoDismissAt: null,
  }
}

export default function MeetingReminderPage() {
  const [state, setState] = useState<MeetingReminderState | null>(null)

  useEffect(() => {
    const reminder = window.rememberMeetingReminder
    if (!reminder) {
      if (process.env.NODE_ENV === 'development') setState(previewState())
      return
    }
    const unsubscribe = reminder.onState(setState)
    void reminder.getState().then(setState)
    return unsubscribe
  }, [])

  if (!state) return <main className="meeting-reminder-root" />

  const text = (dutch: string, english: string) => (state.locale === 'nl' ? dutch : english)
  const ended = state.kind === 'ended'
  const act = (action: MeetingReminderAction) => {
    if (window.rememberMeetingReminder) void window.rememberMeetingReminder.act(action)
    else setState(null)
  }

  return (
    <main className="meeting-reminder-root fixed inset-0 select-none antialiased">
      <section
        key={`${state.kind}:${state.bundleId}`}
        aria-live="polite"
        className="absolute top-4 left-5 flex h-16 w-[360px] items-center gap-3 rounded-2xl bg-white pr-3 pl-3.5 shadow-[0_0_0_1px_oklch(0.129_0.016_255/0.08),0_8px_24px_-8px_oklch(0.129_0.016_255/0.28)] motion-safe:animate-[meeting-reminder-in_360ms_cubic-bezier(0.23,1,0.32,1)] dark:shadow-[0_0_0_1px_oklch(1_0_0/0.12),0_8px_24px_-8px_oklch(0_0_0/0.6)]"
      >
        {state.icon ? (
          <Image
            alt=""
            className="size-9 shrink-0 object-contain"
            height={36}
            src={state.icon}
            unoptimized
            width={36}
          />
        ) : (
          <IconVideo aria-hidden="true" className="size-5 shrink-0 text-slate-500" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-md text-slate-900 leading-5">
            {ended ? text('Meeting afgelopen?', 'Meeting ended?') : text('Meeting opnemen?', 'Record this meeting?')}
          </p>
          <p className="truncate text-slate-500 text-sm leading-4">
            {ended ? text('Opname loopt nog', 'Still recording') : state.appName}
          </p>
        </div>
        <Button className="cursor-pointer" onClick={() => act(ended ? 'open' : 'record')} size="small">
          {ended ? text('Openen', 'Open') : text('Opnemen', 'Record')}
        </Button>
        <button
          aria-label={text('Sluiten', 'Dismiss')}
          className="relative grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-slate-400 transition-colors before:absolute before:-inset-1.5 before:content-[''] hover:bg-slate-100 hover:text-slate-700"
          onClick={() => act('dismiss')}
          type="button"
        >
          <IconCross aria-hidden="true" className="size-3.5" />
        </button>
      </section>
    </main>
  )
}
