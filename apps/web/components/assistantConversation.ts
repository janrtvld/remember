import type { AssistantConversation } from '@remember/shared'

// Bridge snapshots are plain data. Timestamps alone miss redactions and command changes.
// Compare text directly so large, unchanged Markdown bodies never need to be serialized.
function sameSnapshot(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left)) {
    return Array.isArray(right) && left.length === right.length && left.every((item, i) => sameSnapshot(item, right[i]))
  }
  if (Array.isArray(right)) return false
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameSnapshot(Reflect.get(left, key), Reflect.get(right, key)))
  )
}

/** Reconcile only the latest page. Older pages keep their existing rows and scroll anchors. */
export function reconcileAssistantConversation(
  previous: AssistantConversation | null,
  next: AssistantConversation
): AssistantConversation {
  if (!previous || !next.messages.length) return next
  const start = previous.messages.findLastIndex((message) => message.id === next.messages[0]?.id)
  const offset = Math.max(0, start)
  const messages = previous.messages.slice(0, offset)
  let changed = offset + next.messages.length !== previous.messages.length
  for (const message of next.messages) {
    const existing = previous.messages[messages.length]
    if (existing && existing.id === message.id && sameSnapshot(existing, message)) {
      messages.push(existing)
    } else {
      changed = true
      messages.push(message)
    }
  }

  const merged = {
    ...next,
    hasEarlier: offset > 0 ? previous.hasEarlier : next.hasEarlier,
    messages: changed ? messages : previous.messages,
  }
  return !changed && sameSnapshot(previous, merged) ? previous : merged
}
