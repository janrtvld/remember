import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { agentEnvironment } from './agentPaths'
import { bundledClaudeExecutablePath, withClaudeRuntimeEnvironment } from './claudeRuntimePaths'

export function bundledClaudeExecutable() {
  return bundledClaudeExecutablePath({
    isPackaged: app.isPackaged,
    appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath,
  })
}

export function rememberClaudeConfigDirectory() {
  const directory = path.join(app.getPath('userData'), 'claude')
  mkdirSync(directory, { recursive: true })
  return directory
}

export async function claudeProcessEnvironment(executable: string) {
  return withClaudeRuntimeEnvironment(
    await agentEnvironment(executable, app.getPath('home')),
    rememberClaudeConfigDirectory()
  )
}
