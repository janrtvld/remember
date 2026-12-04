export type WikiPatchOperation =
  | { op: 'replace'; old_string: string; new_string: string; replace_all?: boolean }
  | { op: 'insert_before' | 'insert_after'; anchor: string; text: string }
  | { op: 'prepend' | 'append'; text: string }
  | { op: 'replace_range'; from: string; to: string; new_string: string }

export const MAX_WIKI_PATCH_OPERATIONS = 50

/** Agent-facing failure: a stable code for programs, followed by guidance an agent can act on. */
export class WikiAgentError extends Error {
  constructor(code: string, guidance: string) {
    super(`${code}: ${guidance}`)
  }
}

function text(value: unknown, field: string, index: number, allowEmpty = false) {
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0))
    throw new WikiAgentError('invalid-patch', `Nothing was saved. Edit ${index + 1} needs a non-empty \`${field}\`.`)
  return value
}

export function parseWikiPatch(value: unknown): WikiPatchOperation[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new WikiAgentError('invalid-patch', 'Nothing was saved. `patch` must be a non-empty list of edits.')
  if (value.length > MAX_WIKI_PATCH_OPERATIONS)
    throw new WikiAgentError(
      'invalid-patch',
      `Nothing was saved. A patch holds at most ${MAX_WIKI_PATCH_OPERATIONS} edits; send the full content instead.`
    )
  return value.map((entry, index): WikiPatchOperation => {
    const operation = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {}
    switch (operation.op) {
      case 'replace':
        return {
          op: 'replace',
          old_string: text(operation.old_string, 'old_string', index),
          new_string: text(operation.new_string, 'new_string', index, true),
          ...(operation.replace_all === true ? { replace_all: true } : {}),
        }
      case 'insert_before':
      case 'insert_after':
        return {
          op: operation.op,
          anchor: text(operation.anchor, 'anchor', index),
          text: text(operation.text, 'text', index),
        }
      case 'prepend':
      case 'append':
        return { op: operation.op, text: text(operation.text, 'text', index) }
      case 'replace_range':
        return {
          op: 'replace_range',
          from: text(operation.from, 'from', index),
          to: text(operation.to, 'to', index),
          new_string: text(operation.new_string, 'new_string', index, true),
        }
      default:
        throw new WikiAgentError(
          'invalid-patch',
          `Nothing was saved. Edit ${index + 1} has an unknown op; use replace, insert_before, insert_after, prepend, append or replace_range.`
        )
    }
  })
}

function occurrences(content: string, needle: string, from = 0) {
  const found: number[] = []
  for (let index = content.indexOf(needle, from); index >= 0; index = content.indexOf(needle, index + needle.length))
    found.push(index)
  return found
}

function excerpt(content: string, index: number, length: number) {
  const start = Math.max(0, index - 30)
  const end = Math.min(content.length, index + length + 30)
  return `"${start > 0 ? '…' : ''}${content.slice(start, index)}«${content.slice(index, index + length)}»${content.slice(index + length, end)}${end < content.length ? '…' : ''}"`.replace(
    /\n/g,
    '\\n'
  )
}

function uniqueMatch(content: string, needle: string, label: string, field: string, from = 0) {
  const matches = occurrences(content, needle, from)
  if (matches.length === 1) return matches[0]
  if (matches.length === 0)
    throw new WikiAgentError(
      'patch-target-not-found',
      `Nothing was saved. ${label}: \`${field}\` does not occur in the current page. Read the page again and copy the exact text.`
    )
  const listed = matches
    .slice(0, 5)
    .map((index, position) => `${position + 1}. ${excerpt(content, index, needle.length)}`)
    .join('\n')
  throw new WikiAgentError(
    'patch-target-not-unique',
    `Nothing was saved. ${label}: \`${field}\` matches ${matches.length} places:\n${listed}\nAdd surrounding text to make it unique${field === 'old_string' ? ', or set replace_all' : ''}.`
  )
}

/** Applies every edit in order to one in-memory copy; any failure leaves the page untouched. */
export function applyWikiPatch(content: string, operations: WikiPatchOperation[]) {
  let current = content
  operations.forEach((operation, index) => {
    current = applyOperation(current, operation, `Edit ${index + 1} (${operation.op})`)
  })
  return current
}

function applyOperation(current: string, operation: WikiPatchOperation, label: string): string {
  switch (operation.op) {
    case 'replace': {
      if (operation.replace_all) {
        if (!current.includes(operation.old_string)) uniqueMatch(current, operation.old_string, label, 'old_string')
        return current.split(operation.old_string).join(operation.new_string)
      }
      const at = uniqueMatch(current, operation.old_string, label, 'old_string')
      return current.slice(0, at) + operation.new_string + current.slice(at + operation.old_string.length)
    }
    case 'insert_before': {
      const at = uniqueMatch(current, operation.anchor, label, 'anchor')
      return current.slice(0, at) + operation.text + current.slice(at)
    }
    case 'insert_after': {
      const at = uniqueMatch(current, operation.anchor, label, 'anchor') + operation.anchor.length
      return current.slice(0, at) + operation.text + current.slice(at)
    }
    case 'prepend':
      return operation.text + current
    case 'append':
      return current + operation.text
    case 'replace_range': {
      const start = uniqueMatch(current, operation.from, label, 'from')
      const end = uniqueMatch(current, operation.to, label, 'to', start + operation.from.length)
      return current.slice(0, start) + operation.new_string + current.slice(end)
    }
  }
}
