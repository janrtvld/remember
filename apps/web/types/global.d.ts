import type { DictationBridge, EdgeWidgetBridge, MeetingReminderBridge, RememberBridge } from '@remember/shared'

declare global {
  interface Window {
    remember: RememberBridge
    rememberWidget?: EdgeWidgetBridge
    rememberMeetingReminder?: MeetingReminderBridge
    rememberDictation?: DictationBridge
  }
}
