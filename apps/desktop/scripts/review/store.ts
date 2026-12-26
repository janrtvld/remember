import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { type Entry, options, type Review, type Target } from '../../../web/review/model'
import { feedbackFile } from '../../src/main/dailyReview/dayFeedback'

function target(kind: Target['kind'], text: string, key = ''): Target {
  const id = createHash('sha256')
    .update(JSON.stringify([kind, key, text]))
    .digest('hex')
  return { id, kind, text }
}

export function reviewArchive(directory: string) {
  const db = new DatabaseSync(join(directory, 'evidence.sqlite'), { readOnly: true })
  const file = join(directory, feedbackFile)
  const reviews = existsSync(file) ? new DatabaseSync(file) : null
  let writer = reviews
  function list() {
    const reviewed = new Set(
      writer
        ?.prepare('SELECT day FROM review')
        .all()
        .map((row) => row.day)
    )
    return db
      .prepare('SELECT local_day FROM workday WHERE memory_json IS NOT NULL ORDER BY started_at DESC')
      .all()
      .map((row) => ({ day: String(row.local_day), reviewed: reviewed.has(row.local_day) }))
  }
  function load(day: string): Review {
    const row = db
      .prepare(`SELECT id, json_extract(memory_json, '$.summary') AS summary,
      json_extract(memory_json, '$.outcomes') AS outcomes,
      (SELECT group_concat(json_extract(page.value, '$.title'), ', ') FROM json_each(memory_json, '$.knowledgeSuggestions') page
       WHERE json_extract(page.value, '$.slug') LIKE 'people/%') AS people
      FROM workday WHERE local_day=? AND memory_json IS NOT NULL`)
      .get(day)
    if (!row) throw new Error('unknown-day')
    const tasks = db
      .prepare(`SELECT item.id, item.title, max(s.kind = 'meeting') AS meeting FROM work_item item JOIN work_item_source s
      ON s.work_item_id=item.id WHERE s.workday_id=? AND s.kind IN ('meeting','observed')
      AND item.user_edited_title=0 GROUP BY item.id ORDER BY item.created_at, item.id`)
      .all(row.id)
    const saved = writer?.prepare('SELECT entries, revision FROM review WHERE day=?').get(day)
    return {
      day,
      revision: Number(saved?.revision ?? 0),
      entries: JSON.parse(String(saved?.entries ?? '[]')),
      targets: [
        target('summary', String(row.summary ?? '')),
        ...Array.from(new Set<string>(JSON.parse(String(row.outcomes ?? '[]'))), (text) => target('outcome', text)),
        ...tasks.map(
          (task): Target => ({
            ...target('task', String(task.title), String(task.id)),
            origin: task.meeting ? 'meeting' : 'observed',
          })
        ),
        target('people', String(row.people ?? '')),
        target('missing', ''),
      ],
    }
  }
  function save(day: string, revision: number, answers: Entry[]) {
    const current = load(day)
    if (revision !== current.revision) throw new Error('stale')
    const known = new Map([...current.entries, ...current.targets].map((item) => [item.id, item]))
    if (!Array.isArray(answers) || answers.length > known.size) throw new Error('invalid')
    const entries = answers
      .map(({ id, verdict, note, preferred }) => {
        const item = known.get(id)
        if (!item) throw new Error('stale')
        known.delete(id)
        if (
          ![note, preferred, verdict].every((text) => typeof text === 'string' && text.length <= 2000) ||
          (verdict && !Object.hasOwn(options[item.kind], verdict))
        )
          throw new Error('invalid')
        return { id, kind: item.kind, text: item.text, verdict, note: note.trim(), preferred: preferred.trim() }
      })
      .filter((item) => item.verdict || item.note || item.preferred)
    writer ??= new DatabaseSync(file)
    writer.exec(
      `CREATE TABLE IF NOT EXISTS review(day TEXT PRIMARY KEY, revision INTEGER, updated INTEGER, entries TEXT) STRICT`
    )
    const result = writer
      .prepare(`INSERT INTO review VALUES (?,1,?,?)
      ON CONFLICT(day) DO UPDATE SET revision=revision+1, updated=excluded.updated, entries=excluded.entries
      WHERE review.revision=?`)
      .run(day, Date.now(), JSON.stringify(entries), revision)
    if (!result.changes) throw new Error('stale')
    return { revision: revision + 1 }
  }
  return {
    list,
    load,
    save,
    close() {
      writer?.close()
      db.close()
    },
  }
}
