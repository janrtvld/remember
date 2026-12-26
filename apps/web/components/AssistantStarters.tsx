import { useI18n } from '@internal/locales'
import { Button } from '@internal/ui/Button'
import { CalendarDays, ListChecks, MessagesSquare } from 'lucide-react'

const starters = [
  {
    icon: CalendarDays,
    label: 'Mijn dag',
    prompt: 'Vat mijn dag samen. Waar heb ik aan gewerkt en wat heb ik afgerond?',
  },
  {
    icon: MessagesSquare,
    label: 'Laatste gesprek',
    prompt: 'Wat hebben we in mijn laatste gesprek besloten en wie doet wat?',
  },
  { icon: ListChecks, label: 'Open taken', prompt: 'Welke taken staan nog open en wat kan ik het beste eerst doen?' },
]

export function AssistantStarters({ hidden, onSelect }: { hidden: boolean; onSelect: (text: string) => void }) {
  const { t } = useI18n()
  return (
    <div className={`mt-3 flex flex-wrap items-center justify-center gap-x-1 gap-y-1 ${hidden ? 'invisible' : ''}`}>
      {starters.map(({ icon: Icon, label, prompt }) => (
        <Button
          key={label}
          size="small"
          variant="text"
          color="secondary"
          className="gap-1.5 rounded-full px-1.5 sm:px-3 text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 motion-reduce:active:scale-100"
          title={t(prompt)}
          onClick={() => onSelect(t(prompt))}
        >
          <Icon aria-hidden className="size-3.5 text-slate-500" />
          {t(label)}
        </Button>
      ))}
    </div>
  )
}
