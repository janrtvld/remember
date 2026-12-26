import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DayMemory } from '@remember/shared'
import type { AnalysisEvidenceShard } from '../analysisContext'
import { parseClaudeDayMemory, parseDayMemory, parseShardAnalysis } from '../analysisFormat'
import { dayChoices, groundedClaims } from '../dayClaims'
import { relationshipPassages } from '../relationshipPassages'

test('only selects grounded personal results, and one new task per commitment', () => {
  const quote = 'Alex sent the revised draft.'
  const promise = 'Alex: I will call the client tomorrow.'
  const shard: AnalysisEvidenceShard = {
    startedAt: 0,
    endedAt: 10,
    entries: [
      { timestamp: 1, kind: 'screen-context', evidenceId: 'draft', text: quote },
      { timestamp: 2, kind: 'screen-context', evidenceId: 'promise', text: promise },
      { timestamp: 3, kind: 'agent-message', evidenceId: 'agent', text: quote },
      { timestamp: 4, kind: 'transcript', evidenceId: 'speech', text: quote },
    ],
  }
  const result = {
    kind: 'result',
    basis: 'observed-action',
    actor: 'user',
    text: 'Sent the revised draft',
    quote,
    evidenceId: 'draft',
  }
  const commitment = {
    kind: 'commitment',
    basis: 'personal-statement',
    actor: 'user',
    text: 'Call client',
    quote: promise,
    evidenceId: 'promise',
  }
  const analysis = parseShardAnalysis(
    JSON.stringify({
      range: 'morning',
      facts: [],
      activities: [],
      audioConversations: [],
      decisions: [],
      actionPoints: [],
      openLoops: [],
      claims: [
        result,
        { ...result, actor: 'other' },
        { ...result, actor: 'unknown' },
        { ...result, basis: 'context' },
        { ...commitment, basis: 'observed-action', evidenceId: 'draft', quote },
        { ...result, evidenceId: 'agent' },
        { ...result, evidenceId: 'speech' },
        { ...result, quote: 'This quote was invented.' },
        commitment,
        commitment,
      ],
    }),
    shard,
    'Alex'
  )
  const choices = dayChoices([analysis], { outcomes: ['Legacy result'] } as DayMemory)
  assert.equal(choices.outcomes.length, 1)
  assert.equal(choices.commitments.length, 1)
  const task = {
    commitmentIndex: 0,
    title: 'Call client',
    description: 'Confirm delivery.',
    source: { kind: 'task', evidenceId: 'promise', label: 'Client', detail: 'Promised a call' },
  }
  const value = {
    summary: 'Sent the revised draft.',
    outcomes: [0, 1, 0, 'Agent deployed', '0'],
    openTasks: [
      { ...task, title: 'Unaccepted request', commitmentIndex: null },
      { ...task, title: 'Wrong promise', commitmentIndex: 1 },
      { ...task, source: { ...task.source, evidenceId: 'draft' } },
      task,
      { ...task, title: 'Look up number' },
      { ...task, source: { kind: 'conversation', conversationStartTime: '11:00', label: 'Meeting', detail: 'Action' } },
    ],
  }
  const codex = parseDayMemory(JSON.stringify(value), choices)
  const claude = parseClaudeDayMemory(JSON.stringify({ structured_output: value, type: 'result' }), choices)
  assert.deepEqual(claude, codex)
  assert.deepEqual(codex.outcomes, ['Sent the revised draft'])
  assert.deepEqual(codex.openLoops, ['Call client'])
  assert.equal(
    dayChoices([], { ...codex, refreshedAt: 5, coveredThrough: 5, outcomeBasis: 'personal-v1' }).outcomes[0]?.text,
    result.text
  )
})

test('People retrieval recovers the original message without treating repeated screens or summaries as sources', () => {
  const text = 'Nina Bakker\nMijn collega voor contracten is Nina Bakker.'
  const source = { kind: 'screen-context' as const, timestamp: 2, text, evidenceId: 'original' }
  const passages = relationshipPassages(
    [
      { ...source, timestamp: 1, text: 'My manager is Merle de Wit.' },
      source,
      { ...source, timestamp: 3, evidenceId: 'newer' },
      { ...source, kind: 'agent-message', text: 'Their point of contact is John Doe.' },
      { ...source, kind: 'transcript', source: 'episode-summary', text: 'My colleague is Bob Smith.' },
      { ...source, text: 'Ada Morrison shared an update.' },
    ],
    1
  )
  assert.deepEqual(passages, [{ evidenceId: 'newer', quote: text }])
})

test('first-person claims cannot borrow another speaker’s words even when quoted inside a reply', () => {
  const quote = 'I shipped search'
  const result = {
    kind: 'result',
    actor: 'user',
    basis: 'personal-statement',
    quote,
    text: 'Shipped search',
    evidenceId: 'message',
  }
  function claims(text: string) {
    return groundedClaims(
      [result],
      {
        startedAt: 0,
        endedAt: 1,
        entries: [{ timestamp: 0, kind: 'screen-context', evidenceId: 'message', text }],
      },
      'Alex'
    )
  }
  assert.equal(claims('Alex: I shipped search').length, 1)
  assert.equal(claims('Alex sent a message to Tom: I shipped search').length, 1)
  assert.equal(claims('Sam: I shipped search').length, 0)
  assert.equal(claims('Sam:\nI shipped search').length, 0)
  assert.equal(claims('Alex: "Sam: I shipped search"').length, 0)
})

test('multiple relationships in one source survive retrieval and the same page is proposed once', () => {
  const text = 'Nina Bakker is my colleague for contracts.\nLena Evans is my manager for support.'
  assert.equal(relationshipPassages([{ timestamp: 1, kind: 'screen-context', evidenceId: 'roles', text }], 0).length, 2)
  const page = {
    slug: 'people/nina-bakker',
    title: 'Nina Bakker',
    summary: 'Works on contracts',
    changeType: 'created',
  }
  const memory = parseDayMemory(
    JSON.stringify({ summary: '', peopleSuggestions: [page], knowledgeSuggestions: [page] })
  )
  assert.equal(memory.knowledgeSuggestions?.length, 1)
})
