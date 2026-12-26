import { Dialog, DialogBackdrop, DialogDescription, DialogPanel, DialogTitle } from '@headlessui/react'
import { useLocalBridge } from '@internal/context/LocalBridgeProvider'
import { useI18n } from '@internal/locales'
import { Button } from '@internal/ui/Button'
import { Spinner } from '@internal/ui/Spinner'
import { type ComponentProps, useEffect, useState } from 'react'
import { readAssistantSession } from './assistantSession'
import { ListContextMenu } from './ListContextMenu'

type HistoryState = 'loading' | 'empty' | 'busy' | 'changed' | 'error' | { latestMessageId: string }

export function AssistantHistoryMenu({
  children,
  onCleared,
}: Pick<ComponentProps<typeof ListContextMenu<HTMLAnchorElement>>, 'children'> & { onCleared: () => void }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <>
      <ListContextMenu
        label={t('Agent')}
        actions={[{ label: t('Chatgeschiedenis verwijderen…'), danger: true, onSelect: () => setOpen(true) }]}
      >
        {children}
      </ListContextMenu>
      {open ? <ClearHistoryDialog onCleared={onCleared} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

function ClearHistoryDialog({ onClose, onCleared }: { onClose: () => void; onCleared: () => void }) {
  const { t } = useI18n()
  const { bridge } = useLocalBridge()
  const [state, setState] = useState<HistoryState>('loading')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!bridge) return
    let current = true
    void bridge
      .getAssistantConversation()
      .then((conversation) => {
        if (!current) return
        const latest = conversation.messages.at(-1)
        const session = readAssistantSession()
        if (!session) setState('error')
        else if (
          session.submissions.length ||
          session.queueEdit ||
          conversation.activeTurnId ||
          conversation.activeTaskAction ||
          conversation.queuedMessages?.length ||
          conversation.remoteRecoveryRequired
        )
          setState('busy')
        else setState(latest ? { latestMessageId: latest.id } : 'empty')
      })
      .catch(() => {
        if (current) setState('error')
      })
    return () => {
      current = false
    }
  }, [bridge])

  async function clear() {
    if (!bridge || pending || typeof state !== 'object') return
    setPending(true)
    try {
      const result = await bridge.clearAssistantHistory(state.latestMessageId)
      if (result === 'cleared') {
        // A hidden Agent tab has no active subscription. Drop its cached transcript.
        onCleared()
        onClose()
      } else setState(result)
    } catch {
      setState('error')
    } finally {
      setPending(false)
    }
  }

  const messages = {
    loading: t('Gesprek laden'),
    empty: t('Je chatgeschiedenis is al leeg.'),
    busy: t('Rond eerst de lopende opdracht af en controleer eventuele berichten in de wachtrij.'),
    changed: t('De chat is gewijzigd. Controleer de nieuwe berichten en probeer het opnieuw.'),
    error: t('De chatgeschiedenis kon niet worden verwijderd. Probeer het opnieuw.'),
  }
  const confirm = typeof state === 'object'
  return (
    <Dialog
      open
      onClose={() => {
        if (!pending) onClose()
      }}
      className="app-no-drag relative z-50"
    >
      <DialogBackdrop className="fixed inset-0 bg-modal-backdrop" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="w-full max-w-sm rounded-xl bg-white p-5 shadow-raised">
          <DialogTitle className="font-semibold text-slate-950 text-md">
            {t('Chatgeschiedenis verwijderen?')}
          </DialogTitle>
          <DialogDescription className="mt-2 text-pretty text-slate-600 text-ui leading-5">
            {confirm
              ? t(
                  'Alle berichten in de Agent-chat op deze Mac worden definitief verwijderd. Je concept, taken, opnames en Spaces blijven bewaard.'
                )
              : messages[state]}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button size="small" variant="text" color="secondary" disabled={pending} onClick={onClose} data-autofocus>
              {confirm || state === 'loading' ? t('Annuleren') : t('Sluiten')}
            </Button>
            {confirm ? (
              <Button size="small" variant="solid" color="danger" disabled={pending} onClick={() => void clear()}>
                {pending ? <Spinner size="xs" /> : null}
                {t('Verwijderen')}
              </Button>
            ) : null}
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  )
}
