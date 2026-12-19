/** What the board does with a finished phrase of speech, before any model is involved. */

export type Instant =
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'tick' }
  | { kind: 'untick' }
  | { kind: 'view'; view: 'map' | 'list' | 'canvas' }
  | { kind: 'stop' }

export type Heard =
  | { kind: 'instant'; cmd: Instant }
  | { kind: 'card'; prompt: string }
  | { kind: 'directed'; instruction: string }
  | { kind: 'content'; text: string }

/** Whisper's ways of writing the wake word. */
const WAKE = /^\s*(?:hey,?\s+|ok(?:ay)?,?\s+)?(?:board|bored|bord|ward)\b[\s,.:;!-]*/i

const VIEW_WORDS: Record<string, 'map' | 'list' | 'canvas'> = {
  map: 'map', 'mind map': 'map', mindmap: 'map',
  list: 'list', checklist: 'list',
  canvas: 'canvas', drawing: 'canvas', whiteboard: 'canvas', diagram: 'canvas',
}

function instant(raw: string): Instant | null {
  const t = raw.toLowerCase().replace(/[.!?,]+$/g, '').replace(/^please\s+/, '').trim()
  if (/^(undo|undo that|go back)$/.test(t)) return { kind: 'undo' }
  if (/^(redo|redo that)$/.test(t)) return { kind: 'redo' }
  if (/^(tick|tick that|tick it|tick that off|tick it off|mark that done|done with that)$/.test(t)) return { kind: 'tick' }
  if (/^(untick|untick that|untick it)$/.test(t)) return { kind: 'untick' }
  if (/^stop listening$/.test(t)) return { kind: 'stop' }
  const m = /^(?:switch to|show|go to|open)\s+(?:the\s+)?(mind map|mindmap|map|list|checklist|canvas|drawing|whiteboard|diagram)$/.exec(t)
  if (m) return { kind: 'view', view: VIEW_WORDS[m[1]] }
  return null
}

const CARD = /^(?:show|draw|make|give)\s+(?:me|us)\s+(.+)$/i

export function classify(phrase: string): Heard {
  const text = phrase.trim()
  const wake = WAKE.exec(text)
  if (wake) {
    const rest = text.slice(wake[0].length).trim()
    const cmd = instant(rest)
    if (cmd) return { kind: 'instant', cmd }
    const card = CARD.exec(rest.replace(/[.!?]+$/, ''))
    if (card && !/^(?:the\s+)?(?:list|map|mind map|canvas)$/i.test(card[1])) return { kind: 'card', prompt: card[1].trim() }
    if (rest) return { kind: 'directed', instruction: rest }
    return { kind: 'content', text: '' }
  }
  // A few commands are safe without the wake word because nobody says them as content.
  const bare = instant(text)
  if (bare && ['undo', 'redo', 'tick', 'untick'].includes(bare.kind) && text.split(/\s+/).length <= 4) {
    return { kind: 'instant', cmd: bare }
  }
  return { kind: 'content', text }
}
