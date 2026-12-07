import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { agentEnvironment } from './agentPaths'
import { bundledCodexExecutablePath } from './codexRuntimePaths'

export function bundledCodexExecutable() {
  return bundledCodexExecutablePath({
    isPackaged: app.isPackaged,
    appPath: app.getAppPath(),
    resourcesPath: process.resourcesPath,
  })
}

export function rememberCodexHome() {
  const directory = path.join(app.getPath('userData'), 'codex')
  mkdirSync(directory, { recursive: true })
  return directory
}

export async function codexProcessEnvironment(executable: string) {
  return { ...(await agentEnvironment(executable, app.getPath('home'))), CODEX_HOME: rememberCodexHome() }
}
