import { execFile, spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentProvider, AgentStatus, AgentStatuses } from '@remember/shared'
import { app, clipboard } from 'electron'
import {
  type AgentChatIntent,
  agentChatPrompt,
  buildDesktopChatAppleScript,
  matchingRememberMcpServer,
  parseAgentChatInput,
} from './agentChat'
import { type AgentCommandResult, agentStatus } from './agentPaths'
import { getWorkItemAgentExecution } from './agentProjects'
import { resolveClaudeMcpSetupPaths } from './claudeMcpSetupFiles'
import { bundledClaudeExecutable, claudeProcessEnvironment } from './claudeRuntime'
import { getCliSetupStatus } from './cliSetup'
import { cancelCodexChatGptLogin, openCodexChatGptLogin } from './codexAuth'
import { bundledCodexExecutable, codexProcessEnvironment } from './codexRuntime'
import { buildCodexWorkerHandoffPrompt } from './codexWorkerHandoff'
import { terminateAgentProcess, trackAgentCancellation, trackAgentProcess } from './dailyReview/agentProcessLifecycle'
import { getEvidenceStore } from './dailyReview/evidenceRepository'
import { isOfflineMode, requireNetworkAccess } from './networkAccess'
import { getSettings } from './settings'

// The Codex status command only sees that a login file exists, not that its token was rejected.
const rejectedAgentLogins = new Set<AgentProvider>()
const agentStatuses: AgentStatuses = { claude: 'checking', codex: 'checking' }
let notifyStatusChange = () => {}

export function getAgentStatuses(): Readonly<AgentStatuses> {
  return agentStatuses
}

export function onAgentStatusChange(listener: () => void) {
  notifyStatusChange = listener
}

function setAgentStatus(provider: AgentProvider, status: AgentStatus) {
  if (agentStatuses[provider] === status) return status
  agentStatuses[provider] = status
  notifyStatusChange()
  return status
}

export function requireAgentSignIn(provider: AgentProvider) {
  rejectedAgentLogins.add(provider)
  setAgentStatus(provider, 'signed-out')
}

export function findAgentExecutable(provider = getSettings().defaultAgentProvider) {
  const executable = provider === 'codex' ? bundledCodexExecutable() : bundledClaudeExecutable()
  try {
    if (executable) accessSync(executable, constants.X_OK)
    return executable
  } catch {
    return null
  }
}

async function runAgentCommand(provider: AgentProvider, args: readonly string[], timeoutMs: number) {
  const executable = findAgentExecutable(provider)
  if (!executable) throw new Error(`${provider}-runtime-missing`)
  const environment = await (provider === 'codex'
    ? codexProcessEnvironment(executable)
    : claudeProcessEnvironment(executable))
  requireNetworkAccess()
  return new Promise<AgentCommandResult>((resolve) => {
    const child = trackAgentProcess(
      spawn(executable, args, { detached: true, env: environment, stdio: ['ignore', 'pipe', 'pipe'] })
    )
    const output: Buffer[] = []
    const finish = (code: number | null) => {
      clearTimeout(timeout)
      resolve(
        code === null ? { kind: 'failed' } : { kind: 'exited', code, output: Buffer.concat(output).toString('utf8') }
      )
    }
    const timeout = setTimeout(() => terminateAgentProcess(child), timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => output.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => output.push(chunk))
    child.on('error', () => finish(null))
    child.on('close', finish)
  })
}

export async function checkAgent(provider = getSettings().defaultAgentProvider): Promise<AgentStatus> {
  if (provider !== 'claude' && provider !== 'codex') throw new Error('invalid-agent-provider')
  if (!findAgentExecutable(provider)) return setAgentStatus(provider, 'missing')
  if (isOfflineMode()) return setAgentStatus(provider, 'error')
  const result = await runAgentCommand(
    provider,
    provider === 'claude' ? ['auth', 'status', '--json'] : ['login', 'status'],
    5_000
  )
  const status = agentStatus(provider, result)
  return setAgentStatus(provider, status === 'ready' && rejectedAgentLogins.has(provider) ? 'signed-out' : status)
}

export async function openAgentLogin(provider = getSettings().defaultAgentProvider) {
  if (provider !== 'claude' && provider !== 'codex') throw new Error('invalid-agent-provider')
  if (provider === 'codex') {
    const executable = findAgentExecutable(provider)
    if (!executable) throw new Error('codex-runtime-missing')
    return openCodexChatGptLogin(executable, () => {
      void recheckSignIn('codex').catch((error) => console.error('[agent] could not check ChatGPT', error))
    })
  }
  await requireAgentCommand(provider, ['auth', 'login', '--claudeai'], 10 * 60_000, 'claude-login-failed')
  await recheckSignIn(provider)
}

export async function logoutAgent(provider = getSettings().defaultAgentProvider) {
  if (provider === 'codex') await cancelCodexChatGptLogin()
  const args = provider === 'claude' ? ['auth', 'logout'] : ['logout']
  await requireAgentCommand(provider, args, 10_000, `${provider}-logout-failed`)
  await recheckSignIn(provider)
}

function recheckSignIn(provider: AgentProvider) {
  rejectedAgentLogins.delete(provider)
  return checkAgent(provider)
}

async function requireAgentCommand(provider: AgentProvider, args: string[], timeoutMs: number, failure: string) {
  const result = await runAgentCommand(provider, args, timeoutMs)
  if (result.kind === 'exited' && result.code === 0) return
  throw new Error((result.kind === 'exited' && result.output.trim()) || failure)
}

export async function openAgentChat(rawInput: unknown) {
  const intent = parseAgentChatInput(rawInput)
  if (!intent || process.platform !== 'darwin') return false
  requireNetworkAccess()
  return pasteIntoDesktopChat(intent.provider, await agentChatPromptFor(intent))
}

async function agentChatPromptFor(intent: AgentChatIntent) {
  if (intent.kind === 'workItem') {
    const item = getEvidenceStore().getWorkItem(intent.workItemId)
    if (!item) throw new Error('work-item-not-found')
    if (item.agentSessions.some((session) => session.status === 'running'))
      throw new Error('agent-work-item-already-running')
    return buildCodexWorkerHandoffPrompt(item, getWorkItemAgentExecution(item.id, 'codex').workingDirectory)
  }
  const cli = await getCliSetupStatus()
  const profile = {
    commandPath: cli.commandPath,
    dataDirectory: join(app.getPath('userData'), 'daily-review'),
    isolated: !app.isPackaged && !!process.env.REMEMBER_USER_DATA_DIR,
  }
  if (!cli.commandInstalled && (intent.provider === 'claude' || profile.isolated))
    throw new Error('remember-agent-cli-unavailable')
  if (intent.provider === 'codex')
    return agentChatPrompt({ provider: 'codex', query: intent.query, scopedProfile: profile.isolated ? profile : null })
  const config = await readFile(resolveClaudeMcpSetupPaths(homedir(), cli.commandPath).config, 'utf8')
    .then((text): unknown => JSON.parse(text))
    .catch(() => null)
  const mcpServerName = matchingRememberMcpServer(config, profile)
  if (!mcpServerName) throw new Error('remember-agent-claude-profile-not-connected')
  return agentChatPrompt({
    provider: 'claude',
    query: intent.query,
    mcpServerName,
    dataDirectory: profile.dataDirectory,
  })
}

async function pasteIntoDesktopChat(provider: AgentProvider, prompt: string) {
  const previousClipboard = await clipboard.readText()
  await clipboard.writeText(prompt)
  return new Promise<boolean>((resolve) => {
    const abortController = new AbortController()
    const releaseCancellation = trackAgentCancellation(() => abortController.abort())
    execFile(
      '/usr/bin/osascript',
      ['-e', buildDesktopChatAppleScript(provider)],
      { timeout: 8_000, signal: abortController.signal },
      (error) => {
        releaseCancellation()
        void (async () => {
          if ((await clipboard.readText()) === prompt) await clipboard.writeText(previousClipboard)
        })().then(
          () => resolve(!error),
          () => resolve(false)
        )
      }
    )
  })
}
