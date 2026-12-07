import type { AgentProvider } from '@remember/shared'
import { z } from 'zod'

const DESKTOP_BUNDLE_IDS: Record<AgentProvider, string> = {
  codex: 'com.openai.codex',
  claude: 'com.anthropic.claudefordesktop',
}

const agentChatInputSchema = z.union([
  z
    .strictObject({ provider: z.enum(['codex', 'claude']), query: z.string().trim().min(1) })
    .transform(({ provider, query }) => ({ kind: 'query' as const, provider, query: query.slice(0, 20_000) })),
  z
    .strictObject({ provider: z.literal('codex'), workItemId: z.string().trim().min(1).max(200) })
    .transform(({ provider, workItemId }) => ({ kind: 'workItem' as const, provider, workItemId })),
])

const rememberMcpServerSchema = z.object({
  disabled: z.boolean().optional(),
  type: z.literal('stdio').optional(),
  command: z.string(),
  args: z.tuple([z.literal('mcp')]),
  env: z.object({ REMEMBER_DATA_DIR: z.string().optional() }).optional(),
})

export type AgentChatIntent = z.output<typeof agentChatInputSchema>

export type AgentChatProfile = { commandPath: string; dataDirectory: string; isolated: boolean }

export type AgentChatQuery =
  | { provider: 'claude'; query: string; mcpServerName: string; dataDirectory: string }
  | { provider: 'codex'; query: string; scopedProfile: AgentChatProfile | null }

export function parseAgentChatInput(input: unknown): AgentChatIntent | null {
  return agentChatInputSchema.safeParse(input).data ?? null
}

export function agentChatPrompt(chat: AgentChatQuery) {
  if (chat.provider === 'claude')
    return `Use the connected Remember MCP server ${JSON.stringify(chat.mcpServerName)}. First call its remember_status tool and verify dataDirectory is ${JSON.stringify(chat.dataDirectory)}. If it differs or this server is unavailable, stop and ask me to connect the correct Remember profile; do not fall back to another server. Retrieve only context relevant to this question: ${chat.query}`
  if (!chat.scopedProfile) return `$remember ${chat.query}`
  const { commandPath, dataDirectory } = chat.scopedProfile
  const cli = `REMEMBER_AGENT=codex REMEMBER_DATA_DIR=${shellQuote(dataDirectory)} ${shellQuote(commandPath)}`
  return `Use only this Remember CLI/profile prefix for lookups: ${cli}. Do not fall back to another Remember profile. ${chat.query}`
}

export function matchingRememberMcpServer(config: unknown, profile: AgentChatProfile): string | null {
  const servers = z.object({ mcpServers: z.record(z.string(), z.unknown()) }).safeParse(config).data?.mcpServers ?? {}
  const names = Object.entries(servers).flatMap(([name, value]) => {
    const server = rememberMcpServerSchema.safeParse(value).data
    const dataDirectory = server?.env?.REMEMBER_DATA_DIR ?? profile.dataDirectory
    const matches = server && !server.disabled && server.command === profile.commandPath
    return matches && dataDirectory === profile.dataDirectory ? [name] : []
  })
  const preferredName = profile.isolated ? 'remember-dev' : 'remember'
  return names.find((name) => name === preferredName) ?? names[0] ?? null
}

export function buildDesktopChatAppleScript(provider: AgentProvider) {
  const bundleId = DESKTOP_BUNDLE_IDS[provider]
  return `tell application id "${bundleId}" to activate
delay 0.8
tell application "System Events"
  set agentProcess to first application process whose bundle identifier is "${bundleId}"
  tell agentProcess
    set frontmost to true
    keystroke "n" using command down
    delay 0.25
    keystroke "v" using command down
    delay 0.1
    key code 36
  end tell
end tell`
}

function shellQuote(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`
}
