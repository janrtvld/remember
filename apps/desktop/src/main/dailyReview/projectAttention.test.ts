import assert from 'node:assert/strict'
import test from 'node:test'
import { measureProjectAttention } from './projectAttention'

const day = new Date(2026, 4, 12, 0, 0, 1).getTime()
const at = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number)
  return new Date(2026, 4, 12, hours, minutes).getTime()
}
const period = (app: string, start: string, end: string | null) => ({
  app,
  timestamp: at(start),
  endedAt: end ? at(end) : null,
})

test('charges only recorded foreground time inside the attributed intervals', () => {
  const attention = measureProjectAttention(
    [
      { project: 'Harbor', intervals: [{ startTime: '09:00', endTime: '12:00' }] },
      { project: 'Lighthouse', intervals: [{ startTime: '13:00', endTime: '14:00' }] },
    ],
    day,
    [
      period('Editor', '09:00', '10:30'),
      period('Idle', '10:30', '11:30'),
      period('Browser', '11:30', '12:10'),
      period('Editor', '13:15', null),
    ],
    at('13:45')
  )

  assert.deepEqual(
    attention.map(({ project, durationMinutes }) => [project, durationMinutes]),
    [
      ['Harbor', 120],
      ['Lighthouse', 30],
    ]
  )
  assert.deepEqual(attention[0]?.intervals, [{ startTime: '09:00', endTime: '12:00' }])
})

test('never counts a minute for two projects and drops projects without recorded time', () => {
  const attention = measureProjectAttention(
    [
      { project: 'Harbor', intervals: [{ startTime: '09:00', endTime: '10:00' }] },
      { project: 'Lighthouse', intervals: [{ startTime: '09:30', endTime: '10:30' }] },
      { project: 'Away', intervals: [{ startTime: '15:00', endTime: '16:00' }] },
      { project: 'Malformed', intervals: [{ startTime: '11:00', endTime: '10:00' }] },
    ],
    day,
    [period('Editor', '09:00', '10:30')],
    at('18:00')
  )

  assert.deepEqual(
    attention.map(({ project, durationMinutes }) => [project, durationMinutes]),
    [
      ['Harbor', 60],
      ['Lighthouse', 30],
    ]
  )
})
