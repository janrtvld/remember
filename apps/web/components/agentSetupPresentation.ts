import type { AgentProvider, AgentStatus, AppLocale } from '@remember/shared'

const ACTION_LABELS = {
  ready: { nl: 'Gebruik {name}', en: 'Use {name}' },
  'signed-out': { nl: 'Koppel {name}', en: 'Connect {name}' },
  missing: { nl: '{name} niet beschikbaar', en: '{name} unavailable' },
  error: { nl: 'Controleer opnieuw', en: 'Check again' },
  checking: { nl: 'Controleren…', en: 'Checking…' },
} as const satisfies Record<AgentStatus, Record<AppLocale, string>>

export function agentSetupPresentation(
  provider: AgentProvider,
  status: AgentStatus | null,
  busy: boolean,
  locale: AppLocale = 'nl'
) {
  const shown = busy || !status ? 'checking' : status
  return {
    actionLabel: ACTION_LABELS[shown][locale].replace('{name}', provider === 'codex' ? 'ChatGPT' : 'Claude'),
    disabled: shown === 'checking' || shown === 'missing',
  }
}
