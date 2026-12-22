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
  /** Open the box that asks what a new card should show (slice 15). */
  | { kind: 'cardbox' }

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

// ── asking for a card in ordinary words (slice 15) ──

const POLITE = /^(?:(?:please|now)\s+|(?:can|could|would|will)\s+you\s+(?:please\s+)?|(?:i'd like|i want|let's have)\s+)+/i
const MAKE = "(?:(?:create|make|add|draw|build|generate|do|show|give)(?:\\s+(?:me|us))?\\s+)"
/** "create a card", "new explainer card": what comes after it is group 1. */
const NAMES_CARD = new RegExp(`^(?:${MAKE}(?:(?:an?|another|the)\\s+)?|(?:an?|another)\\s+(?=new\\s)|(?=new\\s))(?:new\\s+)?(?:explainer\\s+|animated\\s+)?card\\b(.*)$`, 'i')
/** Words that join "card" to its subject; "a card reader" has none, so it isn't a request. */
const JOIN = /^(?:\s*[:,–—-]\s*|\s+(?:about|on|of|for|showing|explaining|describing|that\s+(?:shows|explains|describes)|to\s+(?:show|explain|describe))\s+|\s+(?=(?:how|why|what|when|where)\b))(.+)$/i
const MOVING = new RegExp(`^${MAKE}(an?\\s+(?:(?:new|short|small|simple|little)\\s+)?(?:animation|explainer|animated\\s+\\w+)\\b.+)$`, 'i')

/** The card a phrase asks for by name: its subject, or '' when it gives none. Null: not a request for one. */
function namedCard(raw: string): string | null {
  const t = raw.trim().replace(/[.!?]+$/, '').replace(POLITE, '')
  const m = NAMES_CARD.exec(t)
  if (!m) return null
  if (!m[1].trim()) return ''
  return JOIN.exec(m[1])?.[1].trim() ?? null
}

/** "create a card explaining X", without "Board,": clear enough when typed or said on purpose. */
export function asksForCard(phrase: string): boolean {
  return !!namedCard(phrase)
}

/** Filing words that merely mention an animation or a card: "move the animation ideas to Marketing". */
const FILING = /^(?:add|move|rename|file|group|sort|tick|untick|remove|delete|merge|link|put)\b/i

/** The host wants something to look at, not notes about it: an animation, or something in a card. */
export function wantsVisual(raw: string): boolean {
  const t = raw.trim().replace(POLITE, '')
  if (/\b(?:in|as|into|on)\s+(?:an?|the)\s+(?:new\s+)?(?:card|(?:\w+\s+)?animation)\b(?!\s+(?:reader|payment)s?)/i.test(t)) return true
  if (FILING.test(t)) return false
  return /^(?:animate|an?\s+(?:\w+\s+)?animat(?:ion|ed))\b/i.test(t) || /\b(?:create|make|draw|build|generate|show|give|want|need|turn|do|see|like)\b.*\banimat(?:ion|ed|e)\b/i.test(t)
}

/** Typed words meant for the board: "Board, undo". "Board: too many meetings" is an item. */
export function saidToBoard(line: string): boolean {
  return /^\s*(?:hey,?\s+|ok(?:ay)?,?\s+)?board\s*,\s*\S/i.test(line)
}

export function classify(phrase: string): Heard {
  const text = phrase.trim()
  const wake = WAKE.exec(text)
  if (wake) {
    const rest = text.slice(wake[0].length).trim()
    const cmd = instant(rest)
    if (cmd) return { kind: 'instant', cmd }
    const named = namedCard(rest)
    if (named !== null) return named ? { kind: 'card', prompt: named } : { kind: 'instant', cmd: { kind: 'cardbox' } }
    const plain = rest.replace(/[.!?]+$/, '').replace(POLITE, '')
    const moving = /^animate\s+(.+)$/i.exec(plain)
    if (moving) return { kind: 'card', prompt: `an animation of ${moving[1].trim()}` }
    const made = MOVING.exec(plain)
    if (made) return { kind: 'card', prompt: made[1].trim() }
    const card = CARD.exec(plain)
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
