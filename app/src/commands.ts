import { templateFromWords, type TemplateKey } from './templates'
/** What the board does with a finished phrase of speech, before any model is involved. */

export type Instant =
  | { kind: 'undo' }
  | { kind: 'redo' }
  | { kind: 'tick' }
  | { kind: 'untick' }
  | { kind: 'view'; view: 'map' | 'list' | 'canvas' }
  | { kind: 'stop' }
  | { kind: 'template'; key: TemplateKey }
  | { kind: 'slide' }
  | { kind: 'style'; name: string }
  /** Accept / dismiss the newest suggestion chip (slice 12). */
  | { kind: 'yes' }
  | { kind: 'no' }
  /** Who answers "Board, …": the thinking partner or the fast scribe (slice 12). */
  | { kind: 'mode'; mode: 'partner' | 'scribe' }
  /** Show words as icons, or words again (slice 13). */
  | { kind: 'icons'; on: boolean }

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

const YES = /^(?:yes|yeah|yep|yes please|ok(?:ay)?(?: do it)?|do it|go ahead|go for it|sure|please do)$/
const NO = /^(?:no|nope|no thanks|no thank you|not now|dismiss(?: that| it)?|skip(?: that| it)?)$/

const bareWords = (raw: string) => raw.toLowerCase().replace(/[.!?,]+/g, '').replace(/\s+/g, ' ').trim()

/** "yes", "do it", "go ahead"...: accepting a suggestion, said on its own. */
export function isYes(raw: string): boolean {
  return YES.test(bareWords(raw))
}

function instant(raw: string): Instant | null {
  const t = raw.toLowerCase().replace(/[.!?,]+$/g, '').replace(/^please\s+/, '').trim()
  const w = bareWords(t)
  if (/^(?:(?:switch to|use|go to)(?: the)? )?(?:scribe(?: mode)?|note ?taker(?: mode)?)$|^just take notes$/.test(w)) return { kind: 'mode', mode: 'scribe' }
  if (/^(?:(?:switch to|use|go to)(?: the)? )?(?:(?:thinking )?partner(?: mode)?)$|^think with me$/.test(w)) return { kind: 'mode', mode: 'partner' }
  if (/^(?:(?:show|use|turn on|switch to)(?: the)? icons|icons(?: on| please)?|turn icons on)$/.test(w)) return { kind: 'icons', on: true }
  if (/^(?:(?:show|use|switch to|back to)(?: the)? words|words(?: please)?|icons off|(?:turn off|hide)(?: the)? icons|turn icons off|no icons)$/.test(w)) return { kind: 'icons', on: false }
  if (YES.test(bareWords(t))) return { kind: 'yes' }
  if (NO.test(bareWords(t))) return { kind: 'no' }
  if (/^(undo|undo that|go back)$/.test(t)) return { kind: 'undo' }
  if (/^(redo|redo that)$/.test(t)) return { kind: 'redo' }
  if (/^(tick|tick that|tick it|tick that off|tick it off|mark that done|done with that)$/.test(t)) return { kind: 'tick' }
  if (/^(untick|untick that|untick it)$/.test(t)) return { kind: 'untick' }
  if (/^stop listening$/.test(t)) return { kind: 'stop' }
  if (/^(?:save|take|make)\s+(?:this|that|it)?\s*(?:as\s+)?(?:a\s+)?slide$|^(?:new|add a?)\s+slide$/.test(t)) return { kind: 'slide' }
  const sm = /^(?:apply|use|switch to|change to|put on)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+(?:style(?:\s+guide)?|theme|look|branding|brand)$/.exec(t)
  if (sm) return { kind: 'style', name: sm[1] }
  const tm = /^(?:make|turn)\s+(?:this|it)\s+(?:into\s+)?(.+)$|^(?:show|lay|draw)\s+(?:this|it)\s+(?:out\s+)?as\s+(.+)$|^(?:switch to|use|show)\s+(?:a\s+|the\s+)?(.+?)(?:\s+template)?$/.exec(t)
  if (tm) {
    const key = templateFromWords(tm[1] ?? tm[2] ?? tm[3])
    if (key) return { kind: 'template', key }
  }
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
