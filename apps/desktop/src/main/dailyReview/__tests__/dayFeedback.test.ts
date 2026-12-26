import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { reviewArchive } from '../../../../scripts/review/store'
import { reviewedDayNeedsRecheck, reviewGuidance } from '../dayFeedback'

test('reviews survive restarts, protect concurrent edits and never place private text in guidance', () => {
  const directory = mkdtempSync(join(tmpdir(), 'review-test-'))
  const db = new DatabaseSync(join(directory, 'evidence.sqlite'))
  db.exec(`CREATE TABLE workday(id,local_day,started_at,memory_json);
    CREATE TABLE work_item(id,title,created_at,user_edited_title);
    CREATE TABLE work_item_source(work_item_id,workday_id,kind);
    INSERT INTO workday VALUES(1,'2026-10-29',1,'{"summary":"Private overview","outcomes":["Team release"]}');
    INSERT INTO work_item VALUES(1,'Review notes',1,0),(2,'My own edit',2,1);
    INSERT INTO work_item_source VALUES(1,1,'observed'),(2,1,'observed');`)
  let archive = reviewArchive(directory)
  try {
    assert.equal(reviewGuidance(directory), '')
    const day = '2026-10-29'
    const { targets } = archive.load(day)
    assert.deepEqual(
      targets.filter((item) => item.kind === 'task').map((item) => item.text),
      ['Review notes']
    )
    const answer = { ...targets[0], verdict: 'wordy', note: 'Private note', preferred: 'Private rewrite' }
    const task = targets.find((item) => item.kind === 'task')
    assert.equal(task?.origin, 'observed')
    const outcome = targets.find((item) => item.kind === 'outcome')
    assert(task && outcome)
    const mixed = [
      answer,
      { ...task, verdict: 'other', note: '', preferred: '' },
      { ...outcome, verdict: 'overstated', note: '', preferred: '' },
    ]
    archive.save(day, 0, mixed)
    archive.close()
    archive = reviewArchive(directory)
    assert.deepEqual(
      archive.load(day).entries.map((item) => item.verdict),
      ['wordy', 'other', 'overstated']
    )
    assert.match(reviewGuidance(directory), /personal promise/)
    assert.match(reviewGuidance(directory), /each verb/)
    assert.match(reviewGuidance(directory, 'task'), /personal promise/)
    assert.doesNotMatch(reviewGuidance(directory, 'task'), /each verb|20 words|Private/)
    const previous = { summary: 'Updated', outcomes: ['Team release'], refreshedAt: 1 }
    assert.equal(reviewedDayNeedsRecheck(directory, day, previous), true)
    assert.equal(
      reviewedDayNeedsRecheck(directory, day, { ...previous, summary: 'Private overview', outcomes: [] }),
      true
    )
    assert.equal(reviewedDayNeedsRecheck(directory, day, { ...previous, outcomes: ['Sent a link'] }), false)
    assert.equal(reviewedDayNeedsRecheck(directory, '2026-10-28', previous), false)
    assert.equal(reviewedDayNeedsRecheck(directory, day, { ...previous, refreshedAt: Date.now() }), false)
    assert.equal(archive.list()[0]?.reviewed, true)
    assert.throws(() => archive.save(day, 0, []), /stale/)
    assert.throws(() => archive.save(day, 1, [{ ...answer, verdict: 'invented' }]), /invalid/)
    assert.match(reviewGuidance(directory), /20 words/)
    assert.doesNotMatch(reviewGuidance(directory), /Private/)
    db.exec(`UPDATE workday SET memory_json='{"summary":"New overview"}'`)
    const refreshed = archive.load(day)
    assert.notEqual(refreshed.targets[0].id, answer.id)
    assert.deepEqual(refreshed.entries[0], answer)
    archive.save(day, 1, [])
    assert.equal(reviewGuidance(directory), '')
    assert.equal(archive.load(day).targets[0].text, 'New overview')
  } finally {
    db.close()
    archive.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
