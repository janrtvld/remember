import type { ProjectAttention, ProjectAttentionInterval } from '@remember/shared'

export const MAX_ATTENTION_PROJECTS = 8

type Span = { startedAt: number; endedAt: number }

export type AttentionActivity = { app?: string; timestamp: number; endedAt?: number | null }

function minuteOfDay(value: string) {
  if (value === '24:00') return 24 * 60
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function timestampForDayMinute(dayStartedAt: number, minute: number) {
  const timestamp = new Date(dayStartedAt)
  timestamp.setHours(0, 0, 0, 0)
  timestamp.setMinutes(minute)
  return timestamp.getTime()
}

function mergeSpans(spans: Span[]) {
  const merged: Span[] = []
  for (const span of spans.slice().sort((first, second) => first.startedAt - second.startedAt)) {
    const previous = merged.at(-1)
    if (previous && span.startedAt <= previous.endedAt) previous.endedAt = Math.max(previous.endedAt, span.endedAt)
    else merged.push({ ...span })
  }
  return merged
}

function overlapMs(span: Span, others: Span[]) {
  return others.reduce(
    (total, other) =>
      total + Math.max(0, Math.min(span.endedAt, other.endedAt) - Math.max(span.startedAt, other.startedAt)),
    0
  )
}

/** Valid HH:mm intervals in chronological order; malformed and empty ones are dropped. */
export function normalizeAttentionIntervals(value: unknown): ProjectAttentionInterval[] {
  if (!Array.isArray(value)) return []
  return value
    .flatMap((item) => {
      if (!item || typeof item !== 'object') return []
      const { startTime, endTime } = item as Partial<ProjectAttentionInterval>
      if (typeof startTime !== 'string' || typeof endTime !== 'string') return []
      const start = minuteOfDay(startTime)
      const end = minuteOfDay(endTime)
      return start != null && end != null && end > start ? [{ startTime, endTime }] : []
    })
    .sort((first, second) => (minuteOfDay(first.startTime) ?? 0) - (minuteOfDay(second.startTime) ?? 0))
}

/**
 * The model only says when a project had the foreground. The minutes are the
 * recorded foreground activity inside those intervals, so idle time is never
 * charged and no minute counts for two projects.
 */
export function measureProjectAttention(
  claims: Pick<ProjectAttention, 'project' | 'intervals'>[],
  dayStartedAt: number,
  activity: AttentionActivity[],
  through: number
): ProjectAttention[] {
  const active = mergeSpans(
    activity
      .filter((entry) => entry.app !== 'Idle')
      .map((entry) => ({ startedAt: entry.timestamp, endedAt: Math.min(entry.endedAt ?? through, through) }))
      .filter((span) => span.endedAt > span.startedAt)
  )
  const claimed = claims
    .flatMap(({ project, intervals }) =>
      normalizeAttentionIntervals(intervals).map((interval) => ({
        project,
        interval,
        startedAt: timestampForDayMinute(dayStartedAt, minuteOfDay(interval.startTime) ?? 0),
        endedAt: timestampForDayMinute(dayStartedAt, minuteOfDay(interval.endTime) ?? 0),
      }))
    )
    .sort((first, second) => first.startedAt - second.startedAt)

  const projects = new Map<string, { activeMs: number; intervals: ProjectAttentionInterval[] }>()
  let claimedThrough = Number.NEGATIVE_INFINITY
  for (const claim of claimed) {
    const startedAt = Math.max(claim.startedAt, claimedThrough)
    if (claim.endedAt <= startedAt) continue
    claimedThrough = claim.endedAt
    const project = projects.get(claim.project) ?? { activeMs: 0, intervals: [] }
    project.activeMs += overlapMs({ startedAt, endedAt: claim.endedAt }, active)
    project.intervals.push(claim.interval)
    projects.set(claim.project, project)
  }

  return Array.from(projects, ([project, { activeMs, intervals }]) => ({
    project,
    durationMinutes: Math.round(activeMs / 60_000),
    description: '',
    intervals,
  }))
    .filter((attention) => attention.durationMinutes > 0)
    .sort((first, second) => second.durationMinutes - first.durationMinutes)
    .slice(0, MAX_ATTENTION_PROJECTS)
}
