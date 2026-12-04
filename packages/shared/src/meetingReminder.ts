import type { AppLocale } from './index'

export type MeetingReminderKind = 'detected' | 'ended'
export type MeetingReminderAction = 'record' | 'open' | 'dismiss'

export interface MeetingReminderState {
  kind: MeetingReminderKind
  appName: string
  bundleId: string
  /** PNG data URL of the call app's icon, resolved before the card is shown. */
  icon: string | null
  locale: AppLocale
  /** When the card closes on its own; null keeps it until the user acts. */
  autoDismissAt: number | null
}

export interface MeetingReminderBridge {
  getState: () => Promise<MeetingReminderState | null>
  onState: (listener: (state: MeetingReminderState | null) => void) => () => void
  act: (action: MeetingReminderAction) => Promise<void>
}

export const MEETING_REMINDER_CHANNELS = {
  getState: 'remember:meeting-reminder:state',
  stateChanged: 'remember:meeting-reminder:changed',
  act: 'remember:meeting-reminder:act',
} as const
