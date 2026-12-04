export interface MicrophoneInputApp {
  bundleId: string
  name: string
  pid: number
}

export type MeetingReminderDecision =
  | { kind: 'detected'; bundleId: string; appName: string }
  | { kind: 'ended'; bundleId: string; appName: string }
  | null

/** Long enough to skip Siri, dictation probes and device checks; short enough to catch the start of a call. */
export const MEETING_START_HOLD_MS = 4_000
/** A meeting app that releases the microphone this long ago counts as a new call when it returns. */
export const MEETING_REARM_AFTER_MS = 2 * 60_000
/** A recorded call app that has released the microphone this long is treated as finished. */
export const MEETING_END_AFTER_MS = 20_000

// Microphone users that are not calls: dictation, recorders, assistants and editors.
const IGNORED_BUNDLE_IDS = new Set([
  'com.electron.wispr-flow',
  'com.superduper.superwhisper',
  'com.goodsnooze.MacWhisper',
  'com.prakashjoshipax.VoiceInk',
  'com.aquavoice.app',
  'com.loom.desktop',
  'com.obsproject.obs-studio',
  'pl.maketheweb.cleanshotx',
  'com.openai.chat',
  'com.openai.codex',
  'com.anthropic.claudefordesktop',
  'com.raycast.macos',
  'com.microsoft.VSCode',
  'com.todesktop.230313mzl4w4u92',
  'dev.warp.Warp-Stable',
  'com.exafunction.windsurf',
  'com.granola.app',
  'so.krisp.krisp',
])

const APPLE_CALL_SERVICES: Record<string, string> = {
  'com.apple.FaceTime': 'FaceTime',
  'com.apple.avconferenced': 'FaceTime',
  'com.apple.telephonyutilities.callservicesd': 'iPhone',
}

const APPLE_CALL_ICONS: Record<string, string> = {
  'com.apple.avconferenced': 'com.apple.FaceTime',
  'com.apple.telephonyutilities.callservicesd': 'com.apple.mobilephone',
}

/** Apple's call services have no icon of their own; show the app the person recognizes. */
export function meetingIconBundleId(bundleId: string) {
  return APPLE_CALL_ICONS[bundleId] ?? bundleId
}

/** Returns the name to show for an app whose microphone use may be a call, or null to ignore it. */
export function meetingAppName(app: MicrophoneInputApp): string | null {
  const appleCall = APPLE_CALL_SERVICES[app.bundleId]
  if (appleCall) return appleCall
  if (/avconferenced/i.test(app.name)) return 'FaceTime'
  if (/callservicesd/i.test(app.name)) return 'iPhone'
  if (app.bundleId.startsWith('pid.') || app.bundleId.startsWith('com.apple.')) return null
  if (IGNORED_BUNDLE_IDS.has(app.bundleId)) return null
  return app.name.replace(/\.app$/i, '').replace(/^zoom\.us$/i, 'Zoom') || null
}

interface CallSession {
  appName: string
  presentSince: number | null
  lastSeenAt: number
  prompted: boolean
}

/**
 * Turns snapshots of microphone users into at most one reminder per call. A call starts when an app
 * holds the microphone continuously; it ends when the app releases it. Muting keeps the microphone open
 * in every common call app, so release is a reliable end signal.
 */
export class MeetingDetector {
  private readonly sessions = new Map<string, CallSession>()
  private recordingSource: string | null = null
  private endedPrompted = false

  observe(apps: MicrophoneInputApp[], now: number) {
    const present = new Map<string, string>()
    for (const app of apps) {
      const appName = meetingAppName(app)
      if (appName) present.set(app.bundleId, appName)
    }
    for (const [bundleId, session] of this.sessions) {
      if (present.has(bundleId)) continue
      if (session.presentSince != null) session.lastSeenAt = now
      session.presentSince = null
      if (now - session.lastSeenAt > MEETING_REARM_AFTER_MS && bundleId !== this.recordingSource) {
        this.sessions.delete(bundleId)
      }
    }
    for (const [bundleId, appName] of present) {
      const session = this.sessions.get(bundleId)
      const returnedLater = session?.presentSince == null && now - (session?.lastSeenAt ?? 0) > MEETING_REARM_AFTER_MS
      if (!session || (returnedLater && bundleId !== this.recordingSource)) {
        this.sessions.set(bundleId, { appName, presentSince: now, lastSeenAt: now, prompted: false })
        continue
      }
      session.appName = appName
      session.lastSeenAt = now
      session.presentSince ??= now
      if (bundleId === this.recordingSource) this.endedPrompted = false
    }
  }

  isPresent(bundleId: string) {
    return this.sessions.get(bundleId)?.presentSince != null
  }

  evaluate(now: number, context: { manualMeetingRecording: boolean; automaticAudioCapture: boolean }) {
    if (!context.manualMeetingRecording) {
      this.recordingSource = null
      this.endedPrompted = false
    } else if (!this.recordingSource) {
      this.recordingSource = this.latestPresentSession()
    }

    if (context.manualMeetingRecording) {
      const source = this.recordingSource ? this.sessions.get(this.recordingSource) : undefined
      if (
        this.recordingSource &&
        source &&
        source.presentSince == null &&
        !this.endedPrompted &&
        now - source.lastSeenAt >= MEETING_END_AFTER_MS
      ) {
        this.endedPrompted = true
        return { kind: 'ended', bundleId: this.recordingSource, appName: source.appName } as const
      }
      return null
    }

    for (const [bundleId, session] of this.sessions) {
      if (session.prompted || session.presentSince == null) continue
      if (now - session.presentSince < MEETING_START_HOLD_MS) continue
      session.prompted = true
      // Always-on capture already records the call; remember that it was seen so a later toggle does not
      // prompt in the middle of it.
      if (context.automaticAudioCapture) continue
      return { kind: 'detected', bundleId, appName: session.appName } as const
    }
    return null
  }

  private latestPresentSession() {
    let latest: [string, number] | null = null
    for (const [bundleId, session] of this.sessions) {
      if (session.presentSince == null) continue
      if (!latest || session.presentSince > latest[1]) latest = [bundleId, session.presentSince]
    }
    return latest?.[0] ?? null
  }
}
