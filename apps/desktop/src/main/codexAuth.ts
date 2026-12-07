import { app, shell } from 'electron'
import { z } from 'zod'
import { type CodexAppServer, createCodexAppServer, initializeCodexServer } from './codexAppServer'
import { codexModelCatalog } from './codexModelCatalog'
import { codexProcessEnvironment } from './codexRuntime'
import { isOfflineMode, requireNetworkAccess } from './networkAccess'

const loginStartSchema = z.object({ authUrl: z.string().min(1), loginId: z.string().min(1) })
const loginCompletedSchema = z.object({ success: z.boolean(), error: z.string().nullish() })

type LoginSession = z.infer<typeof loginStartSchema> & { server: CodexAppServer; onSignedIn: () => void }

let loginSession: LoginSession | null = null

export async function openCodexChatGptLogin(executable: string, onSignedIn: () => void) {
  requireNetworkAccess()
  if (loginSession && !loginSession.server.isClosed()) return shell.openExternal(loginSession.authUrl)

  const server = await startCodexAppServer(executable, handleNotification, () => {
    if (loginSession?.server === server) loginSession = null
  })
  try {
    requireNetworkAccess()
    const start = loginStartSchema.parse(await server.request('account/login/start', { type: 'chatgpt' }))
    loginSession = { ...start, server, onSignedIn }
    requireNetworkAccess()
    await shell.openExternal(start.authUrl)
  } catch (error) {
    if (loginSession?.server === server) await cancelCodexChatGptLogin()
    else server.close()
    throw error
  }
}

export async function cancelCodexChatGptLogin() {
  const session = loginSession
  loginSession = null
  if (!session) return
  if (!isOfflineMode())
    await session.server.request('account/login/cancel', { loginId: session.loginId }).catch(() => {})
  session.server.close()
}

function handleNotification(method: string, params: unknown) {
  if (method !== 'account/login/completed') return
  codexModelCatalog.invalidate()
  const session = loginSession
  loginSession = null
  if (!session) return
  const result = loginCompletedSchema.safeParse(params)
  if (result.success && result.data.success) session.onSignedIn()
  else console.warn('[codex-auth] login did not complete', result.data?.error ?? result.error?.message)
  session.server.close()
}

export async function startCodexAppServer(
  executable: string,
  onNotification: (method: string, params: unknown) => void,
  onClose: () => void
) {
  const environment = await codexProcessEnvironment(executable)
  requireNetworkAccess()
  const server = createCodexAppServer({ executable, env: environment, onNotification, onClose })
  try {
    await initializeCodexServer(server, app.getVersion())
    return server
  } catch (error) {
    server.close()
    throw error
  }
}
