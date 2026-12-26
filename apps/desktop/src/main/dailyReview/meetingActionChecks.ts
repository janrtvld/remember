import { type ConversationSummary, conversationActionPointItems } from '@remember/shared'

// Imports use positional ids. Only carry a check across a reorder when the
// wording is unambiguous. Never transfer completion to a replacement action.
export function preserveMeetingChecks(previous: ConversationSummary | undefined, current: ConversationSummary) {
  if (!previous?.actionPointItems?.some((action) => action.completionEdited)) return current
  const actions = conversationActionPointItems(current)
  const old = conversationActionPointItems(previous)
  const actionPointItems = actions.map((action) => {
    const matches = old.filter((item) => item.text === action.text)
    const source =
      matches.length === 1 && actions.filter((item) => item.text === action.text).length === 1
        ? matches[0]
        : matches.find((item) => item.id === action.id)
    return source?.completionEdited ? { ...action, completed: source.completed, completionEdited: true } : action
  })
  return { ...current, actionPointItems }
}
