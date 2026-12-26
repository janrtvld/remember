function normalized(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

const requestModal = /^(?:(?:can|could|will|would) you|(?:kun|kan|wil|zou) (?:je|jij))\s+/

export function directlyAssignedSpeech(title: string, evidenceQuote: string, transcript: string, userName: string) {
  // Without verified speakers, only a direct named request can create an audio task.
  // A completion claim or a name mentioned as recipient does not establish ownership.
  const quote = normalized(evidenceQuote)
  const name = normalized(userName)
  // Some transcribers omit vocative commas. Only accept that form with
  // an explicit second-person question, never a bare name and verb.
  if (
    !quote.startsWith(`${name},`) &&
    !(quote.startsWith(`${name} `) && requestModal.test(quote.slice(name.length + 1)))
  )
    return false
  const sourceText = normalized(transcript)
  if (quote.length < 12 || !sourceText.includes(quote)) return false
  const prefix = sourceText.slice(0, sourceText.indexOf(quote)).trimEnd()
  if (prefix && !/[.!?]$/.test(prefix)) return false

  const passage = quote.slice(name.length + 1).trim()
  const boundary = passage.search(/[.!?](?=\s|$)/u)
  const request = boundary === -1 ? passage : passage.slice(0, boundary)
  const continuation = boundary === -1 ? '' : passage.slice(boundary + 1)
  // Reasons after the request do not change its addressee. Explicit reversals or
  // first-person continuations remain ambiguous without verified speakers.
  if (
    /\b(?:ik|wij|we|i|instead|myself|ourselves|zelf|overneem|overnemen)\b|\b(?:laat maar|toch niet|niet meer|never mind|nevermind|do not|don't|don’t)\b/u.test(
      continuation
    )
  ) {
    return false
  }
  const modal = requestModal.exec(request)
  const directive = request.slice(modal?.[0].length ?? 0).replace(/^(?:please|alsjeblieft)\s+/, '')
  if (/\b(?:niet|nooit|geen|not|never)\b|\bdon['’]t\b/u.test(directive)) return false
  if (modal) {
    // The explicit addressee owns a simple second-person request regardless of title
    // word order. Nested requests still need ownership reasoning we cannot verify here.
    return (
      directive.length >= 8 &&
      !/\b(?:dat|of|te|whether|if|that)\b/u.test(directive) &&
      !/^(?:have|get|let|ask|tell)\b/u.test(directive) &&
      !/\b(?:ik|wij|we|i|he|she|they|hij|zij)\b/u.test(directive)
    )
  }
  const action = directive.match(/^[\p{L}]+/u)?.[0]
  const titleAction = normalized(title).match(/^[\p{L}]+/u)?.[0]
  if (!action || action !== titleAction) return false
  return !/^(?:ik|wij|we|i|my|our|je|jij|you|hij|zij|he|she|they|het|de|een|the|a|an|dit|dat|this|that|misschien|maybe)$/.test(
    action
  )
}
