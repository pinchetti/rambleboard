import type { Op } from './types'

/** A ref that names an item by its text (slice 14), from a quoted end of a link or also line. */
export const TEXT_REF = 'text:'

export type ParseResult = { ok: true; op: Op } | { ok: false; error: string }

interface Token {
  v: string
  quoted: boolean
}

/** Split a line into words and "quoted strings" (\" escapes a quote). Null if a quote is left open. */
export function tokenize(line: string): Token[] | null {
  const out: Token[] = []
  let i = 0
  while (i < line.length) {
    const c = line[i]
    if (c === ' ' || c === '\t') {
      i++
      continue
    }
    if (c === '"' || c === '“' || c === '”') {
      let v = ''
      i++
      let closed = false
      while (i < line.length) {
        const d = line[i]
        if (d === '\\' && line[i + 1] === '"') {
          v += '"'
          i += 2
          continue
        }
        if (d === '"' || d === '”' || d === '“') {
          closed = true
          i++
          break
        }
        v += d
        i++
      }
      if (!closed) return null
      out.push({ v, quoted: true })
      continue
    }
    let v = ''
    while (i < line.length && line[i] !== ' ' && line[i] !== '\t' && line[i] !== '"') {
      v += line[i]
      i++
    }
    out.push({ v, quoted: false })
  }
  return out
}

const REF = /^#(\d+|new\d+)$/i
/** Anything a line can point at: items (#3), aliases (#new1), shapes (S2), links (L1), relations (R1), cards (C1), slides (P1). */
const ANY_REF = /^(#\d+|#new\d+|[slcpr]\d+)$/i
export const VERBS = ['add', 'category', 'move', 'rename', 'merge', 'tick', 'untick', 'remove', 'title', 'node', 'label', 'link', 'template', 'also'] as const
/** Verbs only the thinking partner may use (slice 12). The scribe's lines with these are refused. */
export const PARTNER_VERBS = ['slide', 'copy', 'insight', 'lens', 'suggest', 'card'] as const
/** An item anywhere in the deck: #3 or #new1 on the open slide, P1#3 on slide P1. */
const DECK_ITEM = /^(?:p\d+)?#(?:\d+|new\d+)$/i
/** A slide: P2, or an alias made in this reply (Pnew1). */
const SLIDE_REF = /^p(?:\d+|new\d+)$/i
const normDeckItem = (v: string) => {
  const i = v.indexOf('#')
  return v.slice(0, i).toUpperCase() + v.slice(i).toLowerCase()
}

function isRef(t: Token | undefined): t is Token {
  return !!t && !t.quoted && REF.test(t.v)
}
/** An item end of also: #3, #new1 or its exact text in quotes. */
function itemEnd(t: Token | undefined): t is Token {
  if (!t) return false
  return t.quoted ? !!t.v.trim() : REF.test(t.v)
}
function endRef(t: Token): string {
  return t.quoted ? TEXT_REF + t.v.trim() : t.v.toLowerCase()
}
function isAnyRef(t: Token | undefined): t is Token {
  return !!t && !t.quoted && ANY_REF.test(t.v)
}
/** Normalise: items and aliases lower-case (#new1), shapes/links/cards upper-case (S2). */
export function normRef(v: string): string {
  return v.startsWith('#') ? v.toLowerCase() : v.toUpperCase()
}
/** Optional trailing icon=name. Returns the icon and the tokens without it. */
function takeIcon(t: Token[]): { icon?: string; rest: Token[] } {
  const i = t.findIndex((x) => !x.quoted && /^icon=/i.test(x.v))
  if (i < 0) return { rest: t }
  const icon = t[i].v.slice(5).toLowerCase()
  return { icon: icon && icon !== 'none' ? icon : undefined, rest: t.filter((_, k) => k !== i) }
}

/** Text arguments must be quoted; a category may be a bare single word. */
function textArg(t: Token | undefined, allowBare = false): string | null {
  if (!t) return null
  if (t.quoted || allowBare) return t.v.trim() || null
  return null
}

/** Parse one line of the wire format (spec section 4). `partner`: also the thinking partner's verbs (slice 12). */
export function parseOp(line: string, opts: { partner?: boolean } = {}): ParseResult {
  const trimmed = line.trim()
  if (!trimmed) return { ok: false, error: 'empty line' }
  const toks = tokenize(trimmed)
  if (!toks) return { ok: false, error: 'unclosed quote' }
  const verb = toks[0].v.toLowerCase()
  const t = toks.slice(1)
  const bad = (why: string): ParseResult => ({ ok: false, error: `${verb}: ${why}` })
  const partnerOnly = (PARTNER_VERBS as readonly string[]).includes(verb) || (verb === 'rename' && t[0]?.v.toLowerCase() === 'category' && !t[0].quoted)
  if (partnerOnly && !opts.partner) return bad('only the thinking partner may do that')

  switch (verb) {
    case 'insight': {
      // insight "text" in "Category" | insight "text" under #3
      const text = textArg(t[0])
      if (!text) return bad('expected "text"')
      const w = t[1]?.quoted ? '' : t[1]?.v.toLowerCase()
      if (w === 'under') {
        if (!isRef(t[2]) || t.length > 3) return bad('expected: under #4')
        return { ok: true, op: { kind: 'add', text, alias: undefined, under: t[2].v.toLowerCase(), synth: true } }
      }
      if (w !== 'in') return bad('expected: in "category" or under #4')
      const c = textArg(t[2], true)
      if (!c || t.length > 3) return bad('expected one category after "in"')
      return { ok: true, op: { kind: 'add', text, category: c, alias: undefined, synth: true } }
    }
    case 'slide': {
      let k = 0
      let alias: string | undefined
      if (t[0] && !t[0].quoted && /^pnew\d+$/i.test(t[0].v)) {
        alias = t[0].v.toUpperCase()
        k = 1
      }
      const title = textArg(t[k])
      if (!title || t.length > k + 1) return bad('expected: slide Pnew1 "Title"')
      return { ok: true, op: { kind: 'newslide', title, alias } }
    }
    case 'copy': {
      const refs: string[] = []
      let k = 0
      while (t[k] && !t[k].quoted && DECK_ITEM.test(t[k].v)) refs.push(normDeckItem(t[k++].v))
      if (!refs.length) return bad('expected item ids like P1#3')
      let to: string | undefined
      let category: string | undefined
      while (t[k]) {
        const w = t[k].quoted ? '' : t[k].v.toLowerCase()
        if (w === 'to' && t[k + 1] && !t[k + 1].quoted && SLIDE_REF.test(t[k + 1].v)) {
          to = t[k + 1].v.toUpperCase()
          k += 2
        } else if (w === 'in' && textArg(t[k + 1], true)) {
          category = textArg(t[k + 1], true)!
          k += 2
        } else return bad('expected: copy P1#2 P1#5 to P3 in "Category"')
      }
      return { ok: true, op: { kind: 'copy', refs, to, category } }
    }
    case 'lens': {
      if (!t[0] || t[0].quoted || !DECK_ITEM.test(t[0].v)) return bad('expected an item id like P1#4')
      const tpl = textArg(t[1], true)
      if (!tpl || t.length > 2) return bad('expected: lens P1#4 "swot"')
      return { ok: true, op: { kind: 'lens', ref: normDeckItem(t[0].v), template: tpl.toLowerCase() } }
    }
    case 'suggest': {
      const text = textArg(t[0])
      const options = t.slice(1).map((x) => textArg(x))
      if (!text || options.length === 1 || options.length > 3 || options.some((o) => !o)) return bad('expected one "suggestion", or a "question" and 2 or 3 "answers"')
      return { ok: true, op: { kind: 'suggest', text, ...(options.length ? { options: options as string[] } : {}) } }
    }
    case 'card': {
      const prompt = textArg(t[0])
      if (!prompt || t.length > 1) return bad('expected one "what to show"')
      return { ok: true, op: { kind: 'askcard', prompt } }
    }
    case 'add': {
      let k = 0
      let alias: string | undefined
      if (isRef(t[0])) {
        if (!/^#new\d+$/i.test(t[0].v)) return bad('a new item takes a #newN alias, not an existing id')
        alias = t[0].v.toLowerCase()
        k = 1
      }
      const text = textArg(t[k])
      if (!text) return bad('expected "text"')
      let category: string | undefined
      if (t[k + 1] && !t[k + 1].quoted && t[k + 1].v.toLowerCase() === 'under') {
        if (!isRef(t[k + 2]) || t.length > k + 3) return bad('expected: under #4')
        return { ok: true, op: { kind: 'add', text, alias, under: t[k + 2].v.toLowerCase() } }
      }
      if (t[k + 1]) {
        if (t[k + 1].v.toLowerCase() !== 'in' || t[k + 1].quoted) return bad('expected: in "category" or under #4')
        const c = textArg(t[k + 2], true)
        if (!c) return bad('expected a category after "in"')
        category = c
        if (t.length > k + 3) return bad('unexpected words at the end')
      }
      return { ok: true, op: { kind: 'add', text, category, alias } }
    }
    case 'category':
    case 'title': {
      const text = textArg(t[0], verb === 'category')
      if (!text || t.length > 1) return bad('expected one "name"')
      return verb === 'category'
        ? { ok: true, op: { kind: 'category', name: text } }
        : { ok: true, op: { kind: 'title', text } }
    }
    case 'move': {
      if (!isRef(t[0])) return bad('expected an item id like #4')
      if (t[1]?.v.toLowerCase() === 'under' && !t[1].quoted) {
        if (!isRef(t[2]) || t.length > 3) return bad('expected: move #4 under #2')
        return { ok: true, op: { kind: 'nest', ref: t[0].v.toLowerCase(), under: t[2].v.toLowerCase() } }
      }
      if (t[1]?.v.toLowerCase() !== 'to') return bad('expected: to "category" or under #2')
      const c = textArg(t[2], true)
      if (!c || t.length > 3) return bad('expected one category')
      return { ok: true, op: { kind: 'move', ref: t[0].v.toLowerCase(), category: c } }
    }
    case 'rename': {
      if (partnerOnly) {
        const from = textArg(t[1], true)
        const to = textArg(t[2], true)
        if (!from || !to || t.length > 3) return bad('expected: rename category "Old" "New"')
        return { ok: true, op: { kind: 'catrename', from, to } }
      }
      if (!isRef(t[0])) return bad('expected an item id like #4')
      const text = textArg(t[1])
      if (!text || t.length > 2) return bad('expected "new text"')
      return { ok: true, op: { kind: 'rename', ref: t[0].v.toLowerCase(), text } }
    }
    case 'merge': {
      if (!isRef(t[0]) || t[1]?.v.toLowerCase() !== 'into' || !isRef(t[2]) || t.length > 3)
        return bad('expected: merge #a into #b')
      return { ok: true, op: { kind: 'merge', ref: t[0].v.toLowerCase(), into: t[2].v.toLowerCase() } }
    }
    case 'tick':
    case 'untick': {
      if (!isRef(t[0]) || t.length > 1) return bad('expected one item id like #4')
      return { ok: true, op: { kind: verb, ref: t[0].v.toLowerCase() } }
    }
    case 'remove': {
      // remove #3 from "NATO": the item leaves one of its extra categories (people only).
      if (isRef(t[0]) && t[1] && !t[1].quoted && t[1].v.toLowerCase() === 'from') {
        const category = textArg(t[2], true)
        if (!category || t.length > 3) return bad('expected: remove #3 from "Category"')
        return { ok: true, op: { kind: 'leave', ref: t[0].v.toLowerCase(), category } }
      }
      if (!isAnyRef(t[0]) || t.length > 1) return bad('expected one id like #4 or S2')
      return { ok: true, op: { kind: 'remove', ref: normRef(t[0].v) } }
    }
    case 'node': {
      const { icon, rest } = takeIcon(t)
      let k = 0
      let alias: string | undefined
      if (rest[0] && !rest[0].quoted && /^#new\d+$/i.test(rest[0].v)) {
        alias = rest[0].v.toLowerCase()
        k = 1
      }
      const text = textArg(rest[k])
      if (!text) return bad('expected "label"')
      let near: string | undefined
      if (rest[k + 1]) {
        if (rest[k + 1].v.toLowerCase() !== 'near' || !isAnyRef(rest[k + 2]) || rest.length > k + 3) return bad('expected: near S1')
        near = normRef(rest[k + 2].v)
      }
      return { ok: true, op: { kind: 'node', text, icon, alias, near } }
    }
    case 'label': {
      const { icon, rest } = takeIcon(t)
      if (!isAnyRef(rest[0])) return bad('expected a shape id like S4')
      const text = textArg(rest[1])
      if (!text || rest.length > 2) return bad('expected "label"')
      return { ok: true, op: { kind: 'label', ref: normRef(rest[0].v), text, icon } }
    }
    case 'also': {
      // also #3 in "NATO"
      // The item may also be named by its exact text: also "Germany" in "NATO".
      if (!itemEnd(t[0]) || !t[1] || t[1].quoted || t[1].v.toLowerCase() !== 'in') return bad('expected: also #3 in "Category"')
      const category = textArg(t[2], true)
      if (!category || t.length > 3) return bad('expected: also #3 in "Category"')
      return { ok: true, op: { kind: 'also', ref: endRef(t[0]), category } }
    }
    case 'link': {
      // link S1 -> S2 "label"   (also accepts "to" instead of "->")
      // Items may also be named by their exact text: link "Saudi Arabia" -> "Germany" "sells oil to".
      const end = (x: Token | undefined) => !!x && (x.quoted ? !!x.v.trim() : ANY_REF.test(x.v))
      if (!end(t[0]) || !t[1] || t[1].quoted || !['->', 'to', '→'].includes(t[1].v.toLowerCase()) || !end(t[2]))
        return bad('expected: link S1 -> S2 "label"')
      const label = t[3] ? textArg(t[3]) : undefined
      if (t.length > 4 || (t[3] && !label)) return bad('expected an optional "label" at the end')
      const ref = (x: Token) => (x.quoted ? TEXT_REF + x.v.trim() : normRef(x.v))
      return { ok: true, op: { kind: 'link', from: ref(t[0]), to: ref(t[2]), label: label ?? undefined } }
    }
    case 'template': {
      const key = textArg(t[0], true)
      if (!key || t.length > 1) return bad('expected one template name, e.g. template "swot"')
      return { ok: true, op: { kind: 'template', key: key.toLowerCase() } }
    }
    default:
      return { ok: false, error: `unknown operation "${toks[0].v}"` }
  }
}

/**
 * What a person types into the box. Operations work as above; anything else becomes an item:
 * "Email: too many newsletters" adds to Email, plain text adds to the default category.
 */
export function parseLoose(line: string, defaultCategory?: string): ParseResult {
  const trimmed = line.trim()
  if (!trimmed) return { ok: false, error: 'empty line' }
  const first = trimmed.split(/\s+/)[0].toLowerCase()
  if ((VERBS as readonly string[]).includes(first)) {
    const r = parseOp(trimmed)
    // "remove clutter from my inbox" is an item, not a failed command.
    if (r.ok || /[#"]/.test(trimmed)) return r
  }
  const m = /^([^:"#]{1,30}):\s*(.+)$/.exec(trimmed)
  if (m) return { ok: true, op: { kind: 'add', text: m[2].trim(), category: m[1].trim() } }
  return { ok: true, op: { kind: 'add', text: trimmed, category: defaultCategory } }
}
