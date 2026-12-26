import { ArrowRight, Check, ChevronLeft, ChevronRight, CircleCheck, MessageSquarePlus, Pencil } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { Button } from '../ui/Button'
import { type DateItem, type Entry, options, type Review, type Target } from './model'

const dates = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const short = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const asDate = (date: string) => new Date(`${date}T12:00:00`)
const headings = {
  summary: 'Overview',
  outcome: 'Outcomes',
  task: 'Tasks',
  people: 'People',
  missing: 'Anything missing?',
}
const empty = {
  summary: 'No overview.',
  outcome: 'No outcomes.',
  task: 'No generated tasks.',
  people: 'No people updates recorded for this day.',
  missing: '',
}
const blank = { verdict: '', note: '', preferred: '' }

async function request<T>(day?: string, body?: object): Promise<T> {
  const response = await fetch(day ? `/api?day=${encodeURIComponent(day)}` : '/api', {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Review': '1', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok)
    throw new Error(
      response.status === 409
        ? 'This day changed. Copy your notes before reloading.'
        : 'Could not reach Remember Review. Try again.'
    )
  return response.json()
}

function Question({ item, onChange }: { item: Entry; onChange: (entry: Entry) => void }) {
  const [editing, setEditing] = useState(Boolean(item.note || item.preferred))
  const { kind, verdict } = item
  const missing = kind === 'missing'
  const details = editing || missing
  return (
    <div className="min-w-0">
      {!missing && (
        <p
          className={
            item.text
              ? 'whitespace-pre-line text-[15px] leading-6 text-slate-800 wrap-anywhere'
              : 'text-sm text-slate-500'
          }
        >
          {item.text || empty[kind]}
        </p>
      )}
      {item.origin && (
        <p className="mt-1 text-slate-500 text-xs">
          {item.origin === 'meeting' ? 'From a meeting' : 'From captured activity'}
        </p>
      )}
      {!missing && (
        <div
          role="group"
          aria-label={item.text || headings[kind]}
          className="-ml-1.5 mt-2 flex flex-wrap items-center gap-1"
        >
          {Object.entries(options[kind]).map(([value, label]) => {
            const active = verdict === value
            return (
              <Button
                key={value}
                size="small"
                variant="text"
                color="secondary"
                aria-pressed={active}
                className={`h-7 px-2 text-xs before:inset-0 ${active ? 'bg-blue-100 text-blue-900 hover:bg-blue-200' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'}`}
                onClick={() => {
                  if ((value === 'missing' || value === 'overstated') && !active) setEditing(true)
                  onChange({ ...item, verdict: active ? '' : value })
                }}
              >
                {value === 'good' && <Check size={14} />}
                {label}
              </Button>
            )
          })}
          <Button
            size="small"
            variant="text"
            color="secondary"
            className="h-7 gap-1.5 px-2 text-xs text-slate-500 before:inset-0 hover:bg-slate-100"
            aria-expanded={details}
            onClick={() => setEditing(!details)}
          >
            {item.note || item.preferred ? <Pencil size={13} /> : <MessageSquarePlus size={14} />}
            {details ? 'Hide note' : 'Add note'}
          </Button>
        </div>
      )}
      {details && (
        <div className={missing ? '' : 'mt-3 grid gap-2'}>
          {!missing && (
            <Field
              label={kind === 'people' ? 'Who should have a page, and why?' : 'What’s wrong?'}
              value={item.note}
              change={(note) => onChange({ ...item, note })}
            />
          )}
          <Field
            label={
              missing
                ? 'A missing task, outcome or detail…'
                : kind === 'people'
                  ? 'What should the page say?'
                  : 'What should it say instead?'
            }
            value={item.preferred}
            change={(preferred) => onChange({ ...item, preferred })}
          />
        </div>
      )}
    </div>
  )
}

function Field({ label, value, change }: { label: string; value: string; change: (text: string) => void }) {
  return (
    <textarea
      className="block min-h-16 w-full resize-y rounded-lg bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
      aria-label={label}
      placeholder={label}
      rows={2}
      maxLength={2000}
      value={value}
      onChange={(event) => change(event.target.value)}
    />
  )
}

function Editor({
  review,
  days,
  onSaved,
  onSelect,
}: {
  review: Review
  days: DateItem[]
  onSaved: (review: Review) => void
  onSelect: (day: string) => void
}) {
  const [entries, setEntries] = useState(review.entries)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const dirty = JSON.stringify(entries) !== JSON.stringify(review.entries)
  const index = days.findIndex((d) => d.day === review.day)
  const next = days
    .slice(index + 1)
    .concat(days.slice(0, index))
    .find((d) => !d.reviewed)
  const old = entries.filter((item) => !review.targets.some((current) => current.id === item.id))
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  async function save(goNext: boolean) {
    setSaving(true)
    setError('')
    try {
      const changed = entries.filter((item) => item.verdict || item.note.trim() || item.preferred.trim())
      const { revision } = await request<{ revision: number }>(review.day, {
        revision: review.revision,
        entries: changed,
      })
      setEntries(changed)
      onSaved({ ...review, revision, entries: changed })
      if (goNext && next) onSelect(next.day)
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setSaving(false)
    }
  }
  function move(day: string) {
    if (dirty) {
      if (!window.confirm('Discard unsaved feedback for this day?')) return
    }
    onSelect(day)
  }
  function question(target: Target) {
    const entry = entries.find((item) => item.id === target.id) ?? { ...target, ...blank }
    return (
      <Question
        key={entry.id}
        item={entry}
        onChange={(changed) => setEntries((current) => [...current.filter((item) => item.id !== changed.id), changed])}
      />
    )
  }
  return (
    <div className="flex h-dvh flex-col bg-white">
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-slate-200 border-b px-4 sm:px-6">
        <div className="flex items-center gap-2 text-sm">
          <span className="hidden font-semibold text-slate-950 sm:block">Remember</span>
          <ChevronRight size={14} className="hidden text-slate-400 sm:block" />
          Day review
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="small"
            color="secondary"
            variant="text"
            className="px-1.5 hover:bg-slate-100"
            disabled={saving || index === days.length - 1}
            aria-label="Previous day"
            onClick={() => move(days[index + 1].day)}
          >
            <ChevronLeft size={16} />
          </Button>
          <select
            aria-label="Choose day"
            className="max-w-48 rounded-md px-1 py-1 text-[13px] hover:bg-slate-100"
            value={review.day}
            disabled={saving}
            onChange={(e) => move(e.target.value)}
          >
            {days.map(({ day, reviewed }) => (
              <option key={day} value={day}>
                {short.format(asDate(day))}
                {reviewed ? ' ✓' : ''}
              </option>
            ))}
          </select>
          <Button
            size="small"
            color="secondary"
            variant="text"
            className="px-1.5 hover:bg-slate-100"
            disabled={saving || index === 0}
            aria-label="Next day"
            onClick={() => move(days[index - 1].day)}
          >
            <ChevronRight size={16} />
          </Button>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <fieldset disabled={saving} className="mx-auto max-w-[740px] px-5 py-8 sm:px-10 sm:py-11">
          <h1 className="font-semibold text-2xl text-slate-950 tracking-tight">{dates.format(asDate(review.day))}</h1>
          {Object.entries(headings).map(([key, title]) => {
            const items = review.targets.filter((item) => item.kind === key)
            return (
              <section key={key} className="border-slate-200 border-b py-6 last:border-b-0">
                <h2 className="mb-3 font-semibold text-[16px] text-slate-950">{title}</h2>
                <div className="grid gap-5">
                  {items.length ? (
                    items.map(question)
                  ) : (
                    <p className="text-sm text-slate-500">{empty[key as Target['kind']]}</p>
                  )}
                </div>
              </section>
            )
          })}
          {old.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm">Earlier versions ({old.length})</summary>
              <div className="mt-4 grid gap-5">{old.map(question)}</div>
            </details>
          )}
          <p className="mt-5 text-slate-500 text-xs leading-5">
            Your notes stay on this Mac. Ratings guide future Day summaries in the updated app. Saving leaves your
            original days and tasks unchanged.
          </p>
        </fieldset>
      </main>
      <footer className="border-slate-200 border-t">
        {error && (
          <p role="alert" className="px-4 pt-3 text-center text-red-700 text-sm">
            {error}
          </p>
        )}
        <div className="mx-auto flex max-w-[740px] flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-10">
          <span role="status" className="flex items-center gap-1.5 text-slate-500 text-xs">
            {saving ? (
              'Saving…'
            ) : dirty ? (
              'Unsaved changes'
            ) : review.revision ? (
              <>
                <CircleCheck size={14} />
                Saved locally
              </>
            ) : (
              `${days.filter((d) => d.reviewed).length} of ${days.length} reviewed`
            )}
          </span>
          <div className="flex gap-2">
            <Button
              size="small"
              variant={next ? 'outline' : 'solid'}
              color={next ? 'secondary' : 'primary'}
              disabled={saving || (!dirty && review.revision > 0)}
              onClick={() => save(false)}
            >
              Save
            </Button>
            {next && (
              <Button
                size="small"
                disabled={saving}
                onClick={() => (!dirty && review.revision ? onSelect(next.day) : save(true))}
              >
                {!dirty && review.revision ? 'Next unreviewed' : 'Save & next'}
                <ArrowRight size={14} />
              </Button>
            )}
          </div>
        </div>
      </footer>
    </div>
  )
}

function App() {
  const [days, setDays] = useState<DateItem[]>([])
  const [review, setReview] = useState<Review>()
  const [status, setStatus] = useState('Loading days…')
  const select = useCallback(async (day: string) => {
    setReview(undefined)
    setStatus('Loading day…')
    try {
      setReview(await request<Review>(day))
    } catch {
      setStatus('Could not open this day.')
    }
  }, [])
  useEffect(() => {
    request<DateItem[]>()
      .then((list) => {
        setDays(list)
        if (!list.length) return setStatus('No days to review yet.')
        select((list.find((item) => !item.reviewed) ?? list[0]).day)
      })
      .catch(() => setStatus('Could not open Remember.'))
  }, [select])
  if (!review)
    return (
      <main className="grid h-dvh place-content-center justify-items-center gap-4 text-slate-600 text-sm">
        <p role="status">{status}</p>
        {!status.startsWith('Loading') && (
          <Button size="small" variant="outline" onClick={() => location.reload()}>
            Reload
          </Button>
        )}
      </main>
    )
  return (
    <Editor
      key={review.day}
      days={days}
      review={review}
      onSelect={select}
      onSaved={(saved) => {
        setReview(saved)
        setDays((current) => current.map((item) => (item.day === saved.day ? { ...item, reviewed: true } : item)))
      }}
    />
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
