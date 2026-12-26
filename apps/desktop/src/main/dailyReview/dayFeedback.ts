import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { DayMemory } from '@remember/shared'

export const feedbackFile = 'day-feedback.sqlite'

// Only fixed guidance crosses the model boundary. Never send the review text,
// historical claims, names or counts. Unmarked items have no vote.
const guidance = {
  'summary:wordy': 'Keep the overview to one sentence of at most 20 words. Lead with the change.',
  'summary:list': 'State the purpose behind the work. Remove any list of results from the overview.',
  'summary:missing':
    'Lead with the purpose and the most consequential change, even if a different project took more time.',
  'summary:wrong': 'Double-check actors and event dates in the overview. Leave uncertain claims out.',
  'outcome:overstated':
    'Check each verb against its source. Drop any headline that implies more than the person actually achieved.',
  'outcome:other': 'Avoid claiming shared results. Include only the exact part the person did.',
  'outcome:unfinished': 'Keep partial work in the overview. Select only finished results or explicit decisions.',
  'outcome:noise': 'Keep at most two outcomes. Leave routine checks and small edits in the timeline.',
  'task:guessed': 'Omit tasks inferred from context, including apparent next steps without explicit acceptance.',
  'task:noise': 'Skip minor steps and routine administration unless explicitly requested as reminders.',
  'task:other':
    'Require a personal promise, explicit acceptance, or a spoken request directly addressing the person by name.',
  'task:done': 'Compare each proposed commitment against later evidence for completion or handoff.',
  'people:wrong': 'Check role boundaries and identity explicitly before proposing any person update.',
  'people:missing':
    'Recheck named collaborators for durable relationship facts even when the project already mentions them.',
}

function readReviews<T>(directory: string, read: (db: DatabaseSync) => T): T | undefined {
  const file = join(directory, feedbackFile)
  if (!existsSync(file)) return
  try {
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      return read(db)
    } finally {
      db.close()
    }
  } catch {
    // An unavailable or incompatible review archive must not block analysis.
    return
  }
}

export function reviewGuidance(directory: string, scope: 'day' | 'task' = 'day') {
  const rows = readReviews(directory, (db) =>
    db
      .prepare(`
      SELECT DISTINCT json_extract(item.value, '$.kind') AS kind, json_extract(item.value, '$.verdict') AS verdict
      FROM (SELECT entries FROM review ORDER BY updated DESC LIMIT 14) reviews,
           json_each(reviews.entries) item
    `)
      .all()
  )
  // An accurate task cannot cancel a different task marked “not mine”.
  const flags = new Set(rows?.map((row) => `${row.kind}:${row.verdict}`))
  return Object.entries(guidance)
    .filter(([key]) => flags.has(key) && (scope === 'day' || key.startsWith('task:')))
    .map(([, instruction]) => instruction)
    .join('\n')
}

// Compare locally against the exact displayed version. A fresh, independently
// supported result later in the day can still be considered on its own merits.
export function reviewedDayNeedsRecheck(
  directory: string,
  day: string,
  memory: Pick<DayMemory, 'summary' | 'outcomes' | 'refreshedAt'>
) {
  const rejected = readReviews(directory, (db) =>
    db
      .prepare(`
      SELECT json_extract(item.value, '$.kind') AS kind, json_extract(item.value, '$.text') AS original
      FROM review, json_each(review.entries) item
      WHERE day = ? AND updated > ? AND json_extract(item.value, '$.verdict') NOT IN ('', 'good')
        AND json_extract(item.value, '$.kind') IN ('summary', 'outcome')
    `)
      .all(day, memory.refreshedAt)
  )
  return (
    rejected?.some(({ kind, original }) =>
      kind === 'summary'
        ? original === memory.summary
        : typeof original === 'string' && memory.outcomes.includes(original)
    ) ?? false
  )
}
