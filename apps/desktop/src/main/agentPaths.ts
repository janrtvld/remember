import { execFile } from 'node:child_process'
import path from 'node:path'
import type { AgentProvider, AgentStatus } from '@remember/shared'

const SHELL_ENVIRONMENT_TIMEOUT_MS = 5_000
const shellEnvironmentCache = new Map<string, Promise<NodeJS.ProcessEnv>>()

export function agentLoginShellEnvironment(homeDirectory: string, environment: NodeJS.ProcessEnv = process.env) {
  const shell = environment.SHELL?.startsWith('/') ? environment.SHELL : '/bin/zsh'
  const cacheKey = `${homeDirectory}\0${shell}`
  const cached = shellEnvironmentCache.get(cacheKey)
  if (cached) return cached

  const pending = new Promise<NodeJS.ProcessEnv>((resolve) => {
    execFile(
      shell,
      ['-lic', '/usr/bin/env -0'],
      {
        cwd: homeDirectory,
        env: { ...environment, HOME: homeDirectory },
        encoding: 'buffer',
        timeout: SHELL_ENVIRONMENT_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
      },
      (error, stdout) => resolve(error ? {} : parseNullDelimitedEnvironment(stdout))
    )
  })
  shellEnvironmentCache.set(cacheKey, pending)
  return pending
}

export function parseNullDelimitedEnvironment(output: Buffer | string): NodeJS.ProcessEnv {
  return Object.fromEntries(
    output
      .toString()
      .split('\0')
      .flatMap((entry) => {
        const separator = entry.indexOf('=')
        return separator > 0 ? [[entry.slice(0, separator), entry.slice(separator + 1)]] : []
      })
  )
}

export function agentProcessEnvironment(
  executable: string,
  homeDirectory: string,
  environment: NodeJS.ProcessEnv = process.env,
  shellEnvironment: NodeJS.ProcessEnv = {}
): NodeJS.ProcessEnv {
  const directories = [
    path.dirname(executable),
    path.join(homeDirectory, '.bun', 'bin'),
    path.join(homeDirectory, '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    ...`${shellEnvironment.PATH ?? ''}${path.delimiter}${environment.PATH ?? ''}`.split(path.delimiter),
  ].filter(Boolean)
  return {
    ...shellEnvironment,
    ...environment,
    HOME: homeDirectory,
    PATH: [...new Set(directories)].join(path.delimiter),
  }
}

export async function agentEnvironment(executable: string, homeDirectory: string) {
  return agentProcessEnvironment(
    executable,
    homeDirectory,
    process.env,
    await agentLoginShellEnvironment(homeDirectory)
  )
}

export type AgentCommandResult = { kind: 'exited'; code: number; output: string } | { kind: 'failed' }

export function agentStatus(provider: AgentProvider, result: AgentCommandResult): AgentStatus {
  if (result.kind === 'failed') return 'error'
  const { code, output } = result
  if (provider === 'codex') {
    if (/not logged in/i.test(output)) return 'signed-out'
    return code === 0 ? 'ready' : 'error'
  }
  const loggedIn = parseLoggedIn(output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1))
  if (loggedIn === undefined) return 'error'
  return loggedIn ? 'ready' : 'signed-out'
}

function parseLoggedIn(json: string): boolean | undefined {
  try {
    const status: unknown = JSON.parse(json)
    if (typeof status === 'object' && status && 'loggedIn' in status && typeof status.loggedIn === 'boolean')
      return status.loggedIn
  } catch {
    /* A missing or partial status object means the CLI state is unknown. */
  }
  return undefined
}
