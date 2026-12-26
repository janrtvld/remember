import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  type ConversationSummary,
  conversationActionPointItems,
  conversationReference,
  type Day,
  updateConversationCheck,
} from '@remember/shared'
import { preserveMeetingChecks } from '../meetingActionChecks'

test('a local meeting check survives reordering and never checks a replacement action', () => {
  const meeting: ConversationSummary = {
    startTime: '11:00',
    endTime: '11:30',
    title: 'Launch',
    description: 'Launch prep',
    actionPoints: ['Review the copy', 'Publish the date'],
  }
  const day = { memory: { conversations: [meeting] } } as Day
  const ref = conversationReference(meeting)
  const action = conversationActionPointItems(meeting)[0]
  assert(action)
  const checked = updateConversationCheck(day, ref, action.id, action.text, true, [])
  const previous = checked.memory?.conversations[0]
  assert(previous)
  const revised = preserveMeetingChecks(previous, {
    ...meeting,
    actionPoints: ['Prepare the slides', 'Review the copy'],
  })
  assert.deepEqual(
    conversationActionPointItems(revised).map((item) => Boolean(item.completed)),
    [false, true]
  )
  assert.throws(() => updateConversationCheck(day, ref, action.id, 'Changed action', true, []), /action-changed/)
  const reopened = updateConversationCheck(checked, ref, action.id, action.text, false, [])
  assert.equal(
    preserveMeetingChecks(reopened.memory?.conversations[0], meeting).actionPointItems?.[0]?.completed,
    false
  )
})
