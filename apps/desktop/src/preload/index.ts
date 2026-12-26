import type { DictationBridge, EdgeWidgetBridge, MeetingReminderBridge, RememberBridge } from '@remember/shared'
import { CHANNELS, DICTATION_CHANNELS, EDGE_WIDGET_CHANNELS, MEETING_REMINDER_CHANNELS } from '@remember/shared'
import { contextBridge, ipcRenderer } from 'electron'

function subscription<T>(channel: string, listener: (value: T) => void) {
  const handler = (_event: Electron.IpcRendererEvent, value: T) => listener(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const bridge: RememberBridge = {
  platform: process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux',
  reportRendererError: (input) => ipcRenderer.send(CHANNELS.reportRendererError, input),
  getUserName: () => ipcRenderer.invoke(CHANNELS.getUserName),
  getState: () => ipcRenderer.invoke(CHANNELS.getState),
  onState: (listener) => subscription(CHANNELS.stateChanged, listener),
  onRecordingAudioLevel: (listener) => subscription(CHANNELS.recordingAudioLevel, listener),
  listDays: () => ipcRenderer.invoke(CHANNELS.listDays),
  searchDays: (query, locale) => ipcRenderer.invoke(CHANNELS.searchDays, query, locale),
  getDayRevision: () => ipcRenderer.invoke(CHANNELS.getDayRevision),
  listDaySnapshot: () => ipcRenderer.invoke(CHANNELS.listDaySnapshot),
  onDays: (listener) => subscription(CHANNELS.daysChanged, listener),
  onMemoryChanged: (listener) => subscription(CHANNELS.memoryChanged, listener),
  listWorkItems: () => ipcRenderer.invoke(CHANNELS.listWorkItems),
  setConversationActionCompleted: (dayId, reference, actionId, text, completed) =>
    ipcRenderer.invoke(CHANNELS.setConversationActionCompleted, dayId, reference, actionId, text, completed),
  adoptConversationAction: (dayId, reference, actionId, text) =>
    ipcRenderer.invoke(CHANNELS.adoptConversationAction, dayId, reference, actionId, text),
  createWorkItem: (input) => ipcRenderer.invoke(CHANNELS.createWorkItem, input),
  updateWorkItem: (itemId, input) => ipcRenderer.invoke(CHANNELS.updateWorkItem, itemId, input),
  updateWorkItemMetadata: (itemId, input) => ipcRenderer.invoke(CHANNELS.updateWorkItemMetadata, itemId, input),
  setWorkItemLifecycle: (itemId, lifecycle) => ipcRenderer.invoke(CHANNELS.setWorkItemLifecycle, itemId, lifecycle),
  recordWorkItemAgentSession: (itemId, input) => ipcRenderer.invoke(CHANNELS.recordWorkItemAgentSession, itemId, input),
  startWorkItemAgentSession: (itemId, input) => ipcRenderer.invoke(CHANNELS.startWorkItemAgentSession, itemId, input),
  finishWorkItemAgentSession: (itemId, sessionId, input) =>
    ipcRenderer.invoke(CHANNELS.finishWorkItemAgentSession, itemId, sessionId, input),
  failWorkItemAgentSession: (itemId, sessionId) =>
    ipcRenderer.invoke(CHANNELS.failWorkItemAgentSession, itemId, sessionId),
  prepareModel: () => ipcRenderer.invoke(CHANNELS.prepareModel),
  pauseCapture: (durationMs) => ipcRenderer.invoke(CHANNELS.pauseCapture, durationMs),
  resumeCapture: () => ipcRenderer.invoke(CHANNELS.resumeCapture),
  startManualMeeting: () => ipcRenderer.invoke(CHANNELS.startManualMeeting),
  updateManualMeetingDetails: (id, title, notes) =>
    ipcRenderer.invoke(CHANNELS.updateManualMeetingDetails, id, title, notes),
  updateManualMeetingStart: (meetingId, startedAt) =>
    ipcRenderer.invoke(CHANNELS.updateManualMeetingStart, meetingId, startedAt),
  pauseManualMeeting: (meetingId) => ipcRenderer.invoke(CHANNELS.pauseManualMeeting, meetingId),
  resumeManualMeeting: (meetingId) => ipcRenderer.invoke(CHANNELS.resumeManualMeeting, meetingId),
  stopManualMeeting: (meetingId, details) => ipcRenderer.invoke(CHANNELS.stopManualMeeting, meetingId, details),
  discardManualMeeting: (meetingId) => ipcRenderer.invoke(CHANNELS.discardManualMeeting, meetingId),
  clearRecentCapture: (cutoff) => ipcRenderer.invoke(CHANNELS.clearRecentCapture, cutoff),
  verifySystemAudio: () => ipcRenderer.invoke(CHANNELS.verifySystemAudio),
  requestMicrophonePermission: () => ipcRenderer.invoke(CHANNELS.requestMicrophonePermission),
  requestAccessibilityPermission: () => ipcRenderer.invoke(CHANNELS.requestAccessibilityPermission),
  showAccessibilityPermissionGuide: () => ipcRenderer.invoke(CHANNELS.showAccessibilityPermissionGuide),
  getAccessibilityPermissionStatus: () => ipcRenderer.invoke(CHANNELS.getAccessibilityPermissionStatus),
  startPermissionGuideDrag: (previewDataUrl) => ipcRenderer.send(CHANNELS.startPermissionGuideDrag, previewDataUrl),
  closePermissionGuide: () => ipcRenderer.send(CHANNELS.closePermissionGuide),
  openSystemAudioSettings: () => ipcRenderer.invoke(CHANNELS.openSystemAudioSettings),
  openMicrophoneSettings: () => ipcRenderer.invoke(CHANNELS.openMicrophoneSettings),
  openAccessibilitySettings: () => ipcRenderer.invoke(CHANNELS.openAccessibilitySettings),
  restartApp: () => ipcRenderer.invoke(CHANNELS.restartApp),
  revealDataFolder: () => ipcRenderer.invoke(CHANNELS.revealDataFolder),
  getSettings: () => ipcRenderer.invoke(CHANNELS.getSettings),
  onSettingsChanged: (listener) => subscription(CHANNELS.settingsChanged, listener),
  updateSettings: (patch) => ipcRenderer.invoke(CHANNELS.updateSettings, patch),
  repairSettings: (action) => ipcRenderer.invoke(CHANNELS.repairSettings, action),
  getRevinoteConnectionStatus: () => ipcRenderer.invoke(CHANNELS.revinoteGetStatus),
  connectRevinote: () => ipcRenderer.invoke(CHANNELS.revinoteConnect),
  syncRevinote: () => ipcRenderer.invoke(CHANNELS.revinoteSync),
  disconnectRevinote: () => ipcRenderer.invoke(CHANNELS.revinoteDisconnect),
  onRevinoteConnectionStatus: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, status: Parameters<typeof listener>[0]) => listener(status)
    ipcRenderer.on(CHANNELS.revinoteStatusChanged, handler)
    return () => ipcRenderer.removeListener(CHANNELS.revinoteStatusChanged, handler)
  },
  getRevinotePostProcessStatus: (episodeId) => ipcRenderer.invoke(CHANNELS.revinotePostProcessGetStatus, episodeId),
  postProcessConversationWithRevinote: (dayId, conversationReference) =>
    ipcRenderer.invoke(CHANNELS.revinotePostProcessConversation, dayId, conversationReference),
  resetPermissionsForDevelopment: () => ipcRenderer.invoke(CHANNELS.resetPermissionsForDevelopment),
  resetAllData: () => ipcRenderer.invoke(CHANNELS.resetAllData),
  getCodexModels: () => ipcRenderer.invoke(CHANNELS.getCodexModels),
  checkAgent: (provider) => ipcRenderer.invoke(CHANNELS.checkAgent, provider),
  openAgentLogin: (provider) => ipcRenderer.invoke(CHANNELS.openAgentLogin, provider),
  logoutAgent: () => ipcRenderer.invoke(CHANNELS.logoutAgent),
  getContextImportPreview: () => ipcRenderer.invoke(CHANNELS.contextImportPreview),
  importAgentContext: () => ipcRenderer.invoke(CHANNELS.contextImportRun),
  getAgentLearningStatus: () => ipcRenderer.invoke(CHANNELS.agentLearningStatus),
  checkAgentLearning: () => ipcRenderer.invoke(CHANNELS.agentLearningCheck),
  openAgentChat: (input) => ipcRenderer.invoke(CHANNELS.openAgentChat, input),
  listAgentProjects: () => ipcRenderer.invoke(CHANNELS.listAgentProjects),
  chooseAgentProject: () => ipcRenderer.invoke(CHANNELS.chooseAgentProject),
  getWorkItemAgentContext: (itemId) => ipcRenderer.invoke(CHANNELS.getWorkItemAgentContext, itemId),
  setWorkItemAgentProject: (itemId, project) => ipcRenderer.invoke(CHANNELS.setWorkItemAgentProject, itemId, project),
  getAssistantTaskActionsEnabled: () => ipcRenderer.invoke(CHANNELS.getAssistantTaskActionsEnabled),
  getAssistantConversation: (beforeMessageId) => ipcRenderer.invoke(CHANNELS.getAssistantConversation, beforeMessageId),
  clearAssistantHistory: (latestMessageId) => ipcRenderer.invoke(CHANNELS.clearAssistantHistory, latestMessageId),
  getAssistantTaskDraft: (workItemId) => ipcRenderer.invoke(CHANNELS.getAssistantTaskDraft, workItemId),
  controlAssistantTask: (input) => ipcRenderer.invoke(CHANNELS.controlAssistantTask, input),
  sendAssistantMessage: (input) => ipcRenderer.invoke(CHANNELS.sendAssistantMessage, input),
  sendAssistantQueuedMessage: (input) => ipcRenderer.invoke(CHANNELS.sendAssistantQueuedMessage, input),
  retryAssistantMessage: (messageId) => ipcRenderer.invoke(CHANNELS.retryAssistantMessage, messageId),
  cancelAssistantTurn: (messageId) => ipcRenderer.invoke(CHANNELS.cancelAssistantTurn, messageId),
  onAssistantChanged: (listener) => subscription(CHANNELS.assistantChanged, listener),
  getAssistantAttention: () => ipcRenderer.invoke(CHANNELS.getAssistantAttention),
  onAssistantAttentionChanged: (listener) => subscription(CHANNELS.assistantAttentionChanged, listener),
  markAssistantRead: (messageId) => ipcRenderer.invoke(CHANNELS.markAssistantRead, messageId),
  setAssistantComposing: (active) => ipcRenderer.invoke(CHANNELS.setAssistantComposing, active),
  dismissAssistantInitiative: (messageId) => ipcRenderer.invoke(CHANNELS.dismissAssistantInitiative, messageId),
  previewAssistantBriefingGrant: () => ipcRenderer.invoke(CHANNELS.previewAssistantBriefingGrant),
  confirmAssistantBriefingGrant: (token) => ipcRenderer.invoke(CHANNELS.confirmAssistantBriefingGrant, token),
  revokeAssistantBriefingGrant: (id) => ipcRenderer.invoke(CHANNELS.revokeAssistantBriefingGrant, id),
  controlAssistantBriefing: (input) => ipcRenderer.invoke(CHANNELS.controlAssistantBriefing, input),
  openAssistantBriefing: (input) => ipcRenderer.invoke(CHANNELS.openAssistantBriefing, input),

  runAgentTurn: (input) => ipcRenderer.invoke(CHANNELS.runAgentTurn, input),
  getAgentInteractions: () => ipcRenderer.invoke(CHANNELS.getAgentInteractions),
  answerAgentInteraction: (answer) => ipcRenderer.invoke(CHANNELS.answerAgentInteraction, answer),
  onAgentInteractionsChanged: (listener) => subscription(CHANNELS.agentInteractionsChanged, listener),
  cancelAgentTurn: (turnId) => ipcRenderer.invoke(CHANNELS.cancelAgentTurn, turnId),
  onAgentTurnUpdate: (listener) => subscription(CHANNELS.agentTurnUpdate, listener),
  refreshDay: (dayId) => ipcRenderer.invoke(CHANNELS.refreshDay, dayId),
  updateTimelineItem: (dayId, itemId, input) => ipcRenderer.invoke(CHANNELS.updateTimelineItem, dayId, itemId, input),
  hideTimelineItem: (dayId, itemId) => ipcRenderer.invoke(CHANNELS.hideTimelineItem, dayId, itemId),
  showHiddenTimelineItems: (dayId) => ipcRenderer.invoke(CHANNELS.showHiddenTimelineItems, dayId),
  addTimelineItemToWiki: (dayId, itemId) => ipcRenderer.invoke(CHANNELS.addTimelineItemToWiki, dayId, itemId),
  getConversationAudioUrl: (dayId, reference) => ipcRenderer.invoke(CHANNELS.getConversationAudioUrl, dayId, reference),
  saveConversationAudio: (dayId, reference) => ipcRenderer.invoke(CHANNELS.saveConversationAudio, dayId, reference),
  setConversationAudioPlayback: (playbackId, active) =>
    ipcRenderer.invoke(CHANNELS.setConversationAudioPlayback, playbackId, active),
  deleteConversation: (dayId, conversationReference) =>
    ipcRenderer.invoke(CHANNELS.deleteConversation, dayId, conversationReference),
  mergeConversations: (dayId, conversationReferences) =>
    ipcRenderer.invoke(CHANNELS.mergeConversations, dayId, conversationReferences),
  recoverConversation: (dayId, episodeIds) => ipcRenderer.invoke(CHANNELS.recoverConversation, dayId, episodeIds),
  recoverAudio: (dayId, momentIds) => ipcRenderer.invoke(CHANNELS.recoverAudio, dayId, momentIds),
  dismissConversationCandidate: (dayId, episodeId) =>
    ipcRenderer.invoke(CHANNELS.dismissConversationCandidate, dayId, episodeId),
  deleteDay: (dayId) => ipcRenderer.invoke(CHANNELS.deleteDay, dayId),
  getWikiOverview: () => ipcRenderer.invoke(CHANNELS.getWikiOverview),
  createLocalWikiSpace: (input) => ipcRenderer.invoke(CHANNELS.createLocalWikiSpace, input),
  removeLocalWikiSpace: (input) => ipcRenderer.invoke(CHANNELS.removeLocalWikiSpace, input),
  updateWikiSpace: (input) => ipcRenderer.invoke(CHANNELS.updateWikiSpace, input),
  reorderWikiSpaces: (input) => ipcRenderer.invoke(CHANNELS.reorderWikiSpaces, input),
  listWikiPages: (spaceId) => ipcRenderer.invoke(CHANNELS.listWikiPages, spaceId),
  createWikiPage: (input) => ipcRenderer.invoke(CHANNELS.createWikiPage, input),
  saveWikiPage: (input) => ipcRenderer.invoke(CHANNELS.saveWikiPage, input),
  deleteWikiPage: (input) => ipcRenderer.invoke(CHANNELS.deleteWikiPage, input),
  getWikiPageHistory: (input) => ipcRenderer.invoke(CHANNELS.getWikiPageHistory, input),
  restoreWikiPageRevision: (input) => ipcRenderer.invoke(CHANNELS.restoreWikiPageRevision, input),
  undoWikiLearning: (input) => ipcRenderer.invoke(CHANNELS.undoWikiLearning, input),
  moveWikiProject: (input) => ipcRenderer.invoke(CHANNELS.moveWikiProject, input),
  moveWikiPage: (input) => ipcRenderer.invoke(CHANNELS.moveWikiPage, input),
  applyKnowledgeSuggestion: (input) => ipcRenderer.invoke(CHANNELS.applyKnowledgeSuggestion, input),
  dismissKnowledgeSuggestion: (input) => ipcRenderer.invoke(CHANNELS.dismissKnowledgeSuggestion, input),
  getCliSetupStatus: () => ipcRenderer.invoke(CHANNELS.cliGetSetupStatus),
  installCliAccess: () => ipcRenderer.invoke(CHANNELS.cliInstall),
  getClaudeMcpSetupStatus: () => ipcRenderer.invoke(CHANNELS.claudeMcpGetSetupStatus),
  installClaudeMcp: () => ipcRenderer.invoke(CHANNELS.claudeMcpInstall),
  getAgentUsage: () => ipcRenderer.invoke(CHANNELS.getAgentUsage),
  getAgentAccountUsage: (provider) => ipcRenderer.invoke(CHANNELS.getAgentAccountUsage, provider),
  listAgentTrace: () => ipcRenderer.invoke(CHANNELS.listAgentTrace),
  getAppIcons: (bundleIds) => ipcRenderer.invoke(CHANNELS.getAppIcons, bundleIds),
  listInstalledApps: () => ipcRenderer.invoke(CHANNELS.listInstalledApps),
  getUpdateState: () => ipcRenderer.invoke(CHANNELS.updateGetState),
  onUpdateState: (listener) => subscription(CHANNELS.updateStateChanged, listener),
  checkForUpdate: () => ipcRenderer.invoke(CHANNELS.updateCheck),
  downloadUpdate: () => ipcRenderer.invoke(CHANNELS.updateDownload),
  restartToUpdate: () => ipcRenderer.invoke(CHANNELS.updateRestart),
}

contextBridge.exposeInMainWorld('remember', bridge)

const edgeWidgetBridge: EdgeWidgetBridge = {
  getState: () => ipcRenderer.invoke(EDGE_WIDGET_CHANNELS.getState),
  onState: (listener) => subscription(EDGE_WIDGET_CHANNELS.stateChanged, listener),
  setInteractive: (interactive) => ipcRenderer.send(EDGE_WIDGET_CHANNELS.setInteractive, interactive),
  showContextMenu: (point) => ipcRenderer.send(EDGE_WIDGET_CHANNELS.showContextMenu, point),
  open: (action) => ipcRenderer.invoke(EDGE_WIDGET_CHANNELS.open, action),
  beginDrag: () => ipcRenderer.invoke(EDGE_WIDGET_CHANNELS.beginDrag),
  finishDrag: (edge) => ipcRenderer.invoke(EDGE_WIDGET_CHANNELS.finishDrag, edge),
}

contextBridge.exposeInMainWorld('rememberWidget', edgeWidgetBridge)

const meetingReminderBridge: MeetingReminderBridge = {
  getState: () => ipcRenderer.invoke(MEETING_REMINDER_CHANNELS.getState),
  onState: (listener) => subscription(MEETING_REMINDER_CHANNELS.stateChanged, listener),
  act: (action) => ipcRenderer.invoke(MEETING_REMINDER_CHANNELS.act, action),
}
contextBridge.exposeInMainWorld('rememberMeetingReminder', meetingReminderBridge)

const dictationBridge: DictationBridge = {
  getHistory: () => ipcRenderer.invoke(DICTATION_CHANNELS.getHistory),
  onHistory: (listener) => subscription(DICTATION_CHANNELS.historyChanged, listener),
  retryNote: (id) => ipcRenderer.invoke(DICTATION_CHANNELS.retryNote, id),
  deleteNote: (id) => ipcRenderer.invoke(DICTATION_CHANNELS.deleteNote, id),
  copyNote: (id) => ipcRenderer.invoke(DICTATION_CHANNELS.copyNote, id),
  downloadNote: (id) => ipcRenderer.invoke(DICTATION_CHANNELS.downloadNote, id),
  getState: () => ipcRenderer.invoke(DICTATION_CHANNELS.getState),
  onState: (listener) => subscription(DICTATION_CHANNELS.stateChanged, listener),
  toggle: (target) => ipcRenderer.invoke(DICTATION_CHANNELS.toggle, target),
  cancel: () => ipcRenderer.invoke(DICTATION_CHANNELS.cancel),
  retry: () => ipcRenderer.invoke(DICTATION_CHANNELS.retry),
  copy: () => ipcRenderer.invoke(DICTATION_CHANNELS.copy),
  prepareModel: () => ipcRenderer.invoke(DICTATION_CHANNELS.prepareModel),
  cancelModelPreparation: () => ipcRenderer.invoke(DICTATION_CHANNELS.cancelModelPreparation),
  requestAccessibility: () => ipcRenderer.invoke(DICTATION_CHANNELS.requestAccessibility),
  refreshMicrophones: () => ipcRenderer.invoke(DICTATION_CHANNELS.refreshMicrophones),
  setShortcutRecording: (recording) => ipcRenderer.invoke(DICTATION_CHANNELS.setShortcutRecording, recording),
}
contextBridge.exposeInMainWorld('rememberDictation', dictationBridge)
