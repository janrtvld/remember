import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { MEETING_REMINDER_CHANNELS, type MeetingReminderState } from '@remember/shared'
import { app, BrowserWindow, ipcMain, screen } from 'electron'
import { getAppIcon } from './appIcons'
import { getDailyReviewState, onDailyReviewStateChange } from './dailyReview'
import {
  MeetingDetector,
  type MeetingReminderDecision,
  type MicrophoneInputApp,
  meetingIconBundleId,
} from './meetingDetection'
import { createRendererRecovery } from './rendererRecovery'
import { getInterfaceLocale, getSettings } from './settings'

// The 360×64 card sits 20px in from the window's left edge and 16px from the top; the rest is room for its
// shadow. Placing the window this way puts the card 12px from the screen's right edge.
const WINDOW_WIDTH = 400
const WINDOW_HEIGHT = 108
const CARD_SCREEN_MARGIN = 12
const CARD_RIGHT_INSET = WINDOW_WIDTH - 20 - 360
const DETECTED_VISIBLE_MS = 20_000
const EVALUATE_INTERVAL_MS = 1_000
const MAX_RESTART_DELAY_MS = 60_000

function helperPath() {
  const packaged = path.join(process.resourcesPath, 'meeting-detector')
  if (app.isPackaged && existsSync(packaged)) return packaged
  return path.join(app.getAppPath(), 'native', 'meeting-detector')
}

function parseInputApps(line: string): MicrophoneInputApp[] | null {
  try {
    const value: unknown = JSON.parse(line)
    if (!value || typeof value !== 'object' || !('apps' in value) || !Array.isArray(value.apps)) return null
    return value.apps.filter(
      (entry: unknown): entry is MicrophoneInputApp =>
        !!entry &&
        typeof entry === 'object' &&
        'bundleId' in entry &&
        typeof entry.bundleId === 'string' &&
        'name' in entry &&
        typeof entry.name === 'string' &&
        'pid' in entry &&
        typeof entry.pid === 'number'
    )
  } catch {
    return null
  }
}

/** Watches which apps use the microphone and offers to record a call with Remember's own recording flow. */
export function createMeetingReminder({
  rendererUrl,
  openPath,
}: {
  rendererUrl: string
  openPath: (path: string) => void
}) {
  if (process.platform !== 'darwin') return () => {}

  const detector = new MeetingDetector()
  let disposed = false
  let helper: ChildProcessWithoutNullStreams | null = null
  let restartTimer: NodeJS.Timeout | null = null
  let restartAttempts = 0
  let reminder: MeetingReminderState | null = null
  let presentationId = 0
  let card: BrowserWindow | null = null
  let manualMeetingRecording = getDailyReviewState().manualMeeting?.status === 'recording'

  function startHelper() {
    if (disposed || helper) return
    const executable = helperPath()
    if (!existsSync(executable)) {
      console.error(`[meeting-reminder] Helper missing at ${executable}`)
      return
    }
    const startedAt = Date.now()
    const child = spawn(executable, [], { stdio: ['pipe', 'pipe', 'pipe'] })
    helper = child
    let buffer = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk
      let newline = buffer.indexOf('\n')
      while (newline !== -1) {
        const apps = parseInputApps(buffer.slice(0, newline))
        buffer = buffer.slice(newline + 1)
        if (apps) {
          detector.observe(apps, Date.now())
          evaluate()
        }
        newline = buffer.indexOf('\n')
      }
      if (buffer.length > 64_000) buffer = ''
    })
    child.stderr.on('data', (chunk: Buffer) => console.error('[meeting-reminder]', chunk.toString('utf8').trim()))
    const handleExit = () => {
      if (helper !== child) return
      helper = null
      if (disposed) return
      // Treat a helper that ran for a while as healthy so a later crash restarts quickly.
      restartAttempts = Date.now() - startedAt > 30_000 ? 0 : restartAttempts + 1
      detector.observe([], Date.now())
      const delay = Math.min(1_000 * 2 ** restartAttempts, MAX_RESTART_DELAY_MS)
      restartTimer = setTimeout(() => {
        restartTimer = null
        startHelper()
      }, delay)
    }
    child.once('error', (error) => {
      console.error('[meeting-reminder] Helper failed', error)
      handleExit()
    })
    child.once('exit', handleExit)
  }

  function evaluate() {
    if (disposed) return
    const now = Date.now()
    if (reminder?.kind === 'detected' && (manualMeetingRecording || !detector.isPresent(reminder.bundleId))) hide()
    if (reminder?.kind === 'ended' && (!manualMeetingRecording || detector.isPresent(reminder.bundleId))) hide()
    if (reminder?.autoDismissAt != null && now >= reminder.autoDismissAt) hide()
    if (reminder && !getSettings().meetingReminderEnabled) hide()

    const decision = detector.evaluate(now, {
      manualMeetingRecording,
      automaticAudioCapture: getSettings().audioCaptureEnabled,
    })
    if (!decision || !getSettings().meetingReminderEnabled) return
    void present(decision)
  }

  // Resolve the icon first so the card never appears with a placeholder that is swapped a moment later.
  async function present(decision: NonNullable<MeetingReminderDecision>) {
    const presentation = ++presentationId
    const icon = await getAppIcon(meetingIconBundleId(decision.bundleId)).catch(() => null)
    const stillRelevant =
      decision.kind === 'detected'
        ? !manualMeetingRecording && detector.isPresent(decision.bundleId)
        : manualMeetingRecording && !detector.isPresent(decision.bundleId)
    if (disposed || presentation !== presentationId || !stillRelevant || !getSettings().meetingReminderEnabled) return
    show({
      kind: decision.kind,
      appName: decision.appName,
      bundleId: decision.bundleId,
      icon,
      locale: getInterfaceLocale(),
      autoDismissAt: decision.kind === 'detected' ? Date.now() + DETECTED_VISIBLE_MS : null,
    })
  }

  function cardBounds() {
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    return {
      x: workArea.x + workArea.width - WINDOW_WIDTH + CARD_RIGHT_INSET - CARD_SCREEN_MARGIN,
      y: workArea.y,
      width: WINDOW_WIDTH,
      height: WINDOW_HEIGHT,
    }
  }

  function show(next: MeetingReminderState) {
    reminder = next
    if (card && !card.isDestroyed()) {
      card.setBounds(cardBounds())
      card.webContents.send(MEETING_REMINDER_CHANNELS.stateChanged, reminder)
      card.showInactive()
      return
    }
    const window = new BrowserWindow({
      ...cardBounds(),
      title: 'Remember meeting reminder',
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      acceptFirstMouse: true,
      hasShadow: false,
      backgroundColor: '#00000000',
      type: 'panel',
      hiddenInMissionControl: true,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    card = window
    window.on('page-title-updated', (event) => event.preventDefault())
    // Stay visible above a full-screen call on any Space without taking focus from it.
    window.setAlwaysOnTop(true, 'screen-saver')
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    const cardUrl = new URL('/meeting-reminder/', rendererUrl).toString()
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event, url) => {
      if (url !== cardUrl) event.preventDefault()
    })
    const recovery = createRendererRecovery({
      canRecover: () => !disposed && card === window && !window.isDestroyed(),
      reload: () => window.loadURL(cardUrl),
      onError: (error) => console.error('[meeting-reminder] Recovery failed', error),
    })
    window.once('ready-to-show', () => {
      if (!window.isDestroyed() && reminder) window.showInactive()
    })
    window.on('closed', () => {
      recovery.dispose()
      if (card === window) card = null
    })
    window.webContents.on('render-process-gone', (_event, details) => {
      if (!recovery.recover(details.reason)) hide()
    })
    void window.loadURL(cardUrl).catch((error) => console.error('[meeting-reminder] Could not load card', error))
  }

  function hide() {
    presentationId++
    reminder = null
    const window = card
    card = null
    if (window && !window.isDestroyed()) window.destroy()
  }

  function isCard(sender: Electron.WebContents) {
    return !!card && !card.isDestroyed() && sender === card.webContents
  }

  ipcMain.handle(MEETING_REMINDER_CHANNELS.getState, (event) => (isCard(event.sender) ? reminder : null))
  ipcMain.handle(MEETING_REMINDER_CHANNELS.act, (event, action: unknown) => {
    if (!isCard(event.sender) || !reminder) return
    if (action !== 'record' && action !== 'open' && action !== 'dismiss') return
    const kind = reminder.kind
    hide()
    if (action === 'record' && kind === 'detected') openPath('/conversations/live/?start=1')
    if (action === 'open') openPath('/conversations/live/')
  })

  const unsubscribeState = onDailyReviewStateChange((state) => {
    const recording = state.manualMeeting?.status === 'recording'
    if (recording === manualMeetingRecording) return
    manualMeetingRecording = recording
    evaluate()
  })
  const evaluateTimer = setInterval(evaluate, EVALUATE_INTERVAL_MS)
  evaluateTimer.unref()
  startHelper()

  return () => {
    disposed = true
    clearInterval(evaluateTimer)
    if (restartTimer) clearTimeout(restartTimer)
    unsubscribeState()
    ipcMain.removeHandler(MEETING_REMINDER_CHANNELS.getState)
    ipcMain.removeHandler(MEETING_REMINDER_CHANNELS.act)
    hide()
    helper?.kill()
    helper = null
  }
}
