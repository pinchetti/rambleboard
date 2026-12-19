import type { Actor, Board, Card, Category, Item, Op, Shape } from './types'
import { parseLoose, parseOp } from './parse'
import { freeSpot, nodeWidth, NODE_H, validIcon } from './geometry'
import { isTemplate, TEMPLATES } from './templates'

export const OTHER = 'Other'
export const MAX_TEXT = 120
const HISTORY = 500

export function catKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

function norm(text: string): string {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function emptyBoard(title = "What we're dealing with"): Board {
  return {
    title, template: 'mindmap', categories: [], items: [], shapes: [], links: [], cards: [], slides: [], gone: {},
    nextId: 1, nextShape: 1, nextLink: 1, nextCard: 1, nextSlide: 1,
  }
}

/** Boards saved by older versions lack the canvas, template and slide fields. */
export function upgradeBoard(b: Partial<Board>): Board {
  return { ...emptyBoard(), ...b } as Board
}

/** #newN aliases a model gives new items within one streamed reply. */
export type Aliases = Map<string, string>

export interface ApplyResult {
  ok: boolean
  board: Board
  error?: string
  /** Id of the item an add created. */
  created?: string
  /** The checklist item this change was about (what "tick that" means next). */
  touched?: string
}

function ensureCategory(b: Board, name: string): Category {
  const key = catKey(name)
  let c = b.categories.find((x) => x.key === key)
  if (!c) {
    c = { key, name: name.trim() }
    b.categories.push(c)
  }
  return c
}

type Resolved = { ok: true; item: Item } | { ok: false; error: string }

function realId(ref: string, aliases: Aliases): { id: string } | { error: string } {
  if (/^#new\d+$/i.test(ref)) {
    const real = aliases.get(ref.toLowerCase())
    return real ? { id: real } : { error: `unknown alias ${ref}` }
  }
  return { id: ref.startsWith('#') ? ref.toLowerCase() : ref.toUpperCase() }
}

export function resolveRef(b: Board, ref: string, aliases: Aliases): Resolved {
  const r = realId(ref, aliases)
  if ('error' in r) return { ok: false, error: r.error }
  const id = r.id
  const item = b.items.find((i) => i.id === id)
  if (item) return { ok: true, item }
  if (b.gone[id]) return { ok: false, error: `stale: ${id} ${b.gone[id]}` }
  return { ok: false, error: `no such item ${id}` }
}

function resolveShape(b: Board, ref: string, aliases: Aliases): { ok: true; shape: Shape } | { ok: false; error: string } {
  const r = realId(ref, aliases)
  if ('error' in r) return { ok: false, error: r.error }
  const shape = b.shapes.find((s) => s.id === r.id)
  if (shape) return { ok: true, shape }
  if (b.gone[r.id]) return { ok: false, error: `stale: ${r.id} ${b.gone[r.id]}` }
  return { ok: false, error: `no such shape ${r.id}` }
}

function resolveCard(b: Board, ref: string): Card | undefined {
  return b.cards.find((c) => c.id === ref.toUpperCase())
}

const taken = (b: Board) => [...b.shapes, ...b.cards]

/**
 * Apply one operation. Pure: returns a new board, never mutates the old one.
 * Invariants: only people remove; stale ids are refused, never guessed.
 */
export function applyOp(board: Board, op: Op, actor: Actor, aliases: Aliases = new Map()): ApplyResult {
  const b: Board = structuredClone(board)
  const fail = (error: string): ApplyResult => ({ ok: false, board, error })
  const ref = (r: string) => resolveRef(b, r, aliases)

  switch (op.kind) {
    case 'add': {
      const text = op.text.trim()
      if (!text) return fail('add: empty text')
      if (text.length > MAX_TEXT) return fail(`add: longer than ${MAX_TEXT} characters`)
      if (op.alias && aliases.has(op.alias)) return fail(`add: alias ${op.alias} already used`)
      const dupe = b.items.find((i) => norm(i.text) === norm(text))
      if (dupe) return fail(`add: duplicate of ${dupe.id}`)
      const cat = ensureCategory(b, op.category?.trim() || OTHER)
      const id = `#${b.nextId++}`
      b.items.push({ id, text, category: cat.key, ticked: false, notes: [], createdBy: actor })
      if (op.alias) aliases.set(op.alias, id)
      return { ok: true, board: b, created: id, touched: id }
    }
    case 'category':
      ensureCategory(b, op.name)
      return { ok: true, board: b }
    case 'title':
      b.title = op.text.trim()
      return { ok: true, board: b }
    case 'move': {
      const r = ref(op.ref)
      if (!r.ok) return fail(`move: ${r.error}`)
      r.item.category = ensureCategory(b, op.category).key
      return { ok: true, board: b, touched: r.item.id }
    }
    case 'rename': {
      const r = ref(op.ref)
      if (!r.ok) return fail(`rename: ${r.error}`)
      const text = op.text.trim()
      if (!text || text.length > MAX_TEXT) return fail('rename: bad text')
      r.item.text = text
      return { ok: true, board: b, touched: r.item.id }
    }
    case 'merge': {
      const src = ref(op.ref)
      if (!src.ok) return fail(`merge: ${src.error}`)
      const dst = ref(op.into)
      if (!dst.ok) return fail(`merge: ${dst.error}`)
      if (src.item.id === dst.item.id) return fail('merge: an item cannot merge into itself')
      dst.item.notes.push(src.item.text, ...src.item.notes)
      b.items = b.items.filter((i) => i.id !== src.item.id)
      b.gone[src.item.id] = `was merged into ${dst.item.id}`
      return { ok: true, board: b, touched: dst.item.id }
    }
    case 'tick':
    case 'untick': {
      const r = ref(op.ref)
      if (!r.ok) return fail(`${op.kind}: ${r.error}`)
      r.item.ticked = op.kind === 'tick'
      r.item.tickedBy = op.kind === 'tick' ? actor : undefined
      return { ok: true, board: b, touched: r.item.id }
    }
    case 'remove': {
      if (actor !== 'person') return fail('remove: refused, only people can remove items')
      const id = op.ref.startsWith('#') ? op.ref.toLowerCase() : op.ref.toUpperCase()
      if (id.startsWith('S')) {
        const s = resolveShape(b, id, aliases)
        if (!s.ok) return fail(`remove: ${s.error}`)
        b.shapes = b.shapes.filter((x) => x.id !== id)
        for (const l of b.links.filter((l) => l.from === id || l.to === id)) b.gone[l.id] = 'was removed'
        b.links = b.links.filter((l) => l.from !== id && l.to !== id)
      } else if (id.startsWith('L')) {
        if (!b.links.some((l) => l.id === id)) return fail(`remove: no such link ${id}`)
        b.links = b.links.filter((l) => l.id !== id)
      } else if (id.startsWith('C')) {
        if (!resolveCard(b, id)) return fail(`remove: no such card ${id}`)
        b.cards = b.cards.filter((c) => c.id !== id)
      } else if (id.startsWith('P')) {
        if (!b.slides.some((x) => x.id === id)) return fail(`remove: no such slide ${id}`)
        b.slides = b.slides.filter((x) => x.id !== id)
      } else {
        const r = ref(id)
        if (!r.ok) return fail(`remove: ${r.error}`)
        b.items = b.items.filter((i) => i.id !== r.item.id)
      }
      b.gone[id] = 'was removed'
      return { ok: true, board: b }
    }
    case 'node': {
      const text = op.text.trim()
      if (!text || text.length > 60) return fail('node: label must be 1-60 characters')
      if (op.alias && aliases.has(op.alias)) return fail(`node: alias ${op.alias} already used`)
      const dupe = b.shapes.find((s) => norm(s.label) === norm(text))
      if (dupe) {
        // Saying a component's name again shouldn't draw it twice; let later lines link to it.
        if (op.alias) aliases.set(op.alias, dupe.id)
        return fail(`node: "${text}" is already on the canvas as ${dupe.id}`)
      }
      let near: Shape | undefined
      if (op.near) {
        const n = resolveShape(b, op.near, aliases)
        if (n.ok) near = n.shape
      }
      const icon = validIcon(op.icon)
      const w = nodeWidth(text, icon)
      const spot = freeSpot(w, NODE_H, taken(b), near)
      const id = `S${b.nextShape++}`
      b.shapes.push({ id, kind: 'box', ...spot, label: text, icon, createdBy: actor })
      if (op.alias) aliases.set(op.alias, id)
      return { ok: true, board: b, created: id }
    }
    case 'label': {
      const s = resolveShape(b, op.ref, aliases)
      if (!s.ok) return fail(`label: ${s.error}`)
      const text = op.text.trim()
      if (!text || text.length > 60) return fail('label: must be 1-60 characters')
      s.shape.label = text
      s.shape.icon = validIcon(op.icon) ?? s.shape.icon
      return { ok: true, board: b }
    }
    case 'link': {
      const a = resolveShape(b, op.from, aliases)
      if (!a.ok) return fail(`link: ${a.error}`)
      const c = resolveShape(b, op.to, aliases)
      if (!c.ok) return fail(`link: ${c.error}`)
      if (a.shape.id === c.shape.id) return fail('link: a shape cannot link to itself')
      const existing = b.links.find((l) => l.from === a.shape.id && l.to === c.shape.id)
      if (existing) {
        if (op.label && !existing.label) existing.label = op.label.trim()
        else return fail(`link: ${a.shape.id} -> ${c.shape.id} already exists`)
        return { ok: true, board: b }
      }
      const id = `L${b.nextLink++}`
      b.links.push({ id, from: a.shape.id, to: c.shape.id, label: op.label?.trim() ?? '', createdBy: actor })
      return { ok: true, board: b, created: id }
    }
    case 'shape': {
      if (actor !== 'person') return fail('shape: only people draw shapes')
      const sh = op.shape
      if (!(sh.w > 0 && sh.h > 0)) return fail('shape: empty')
      const id = `S${b.nextShape++}`
      b.shapes.push({ ...sh, x: Math.round(sh.x), y: Math.round(sh.y), w: Math.round(sh.w), h: Math.round(sh.h), id, label: sh.label ?? '', icon: validIcon(sh.icon), createdBy: 'person' })
      return { ok: true, board: b, created: id }
    }
    case 'place': {
      if (actor !== 'person') return fail('place: only people move things')
      const target: { x: number; y: number; w: number; h: number } | undefined =
        b.shapes.find((s) => s.id === op.ref) ?? resolveCard(b, op.ref)
      if (!target) return fail(`place: no such shape or card ${op.ref}`)
      target.x = Math.round(op.x)
      target.y = Math.round(op.y)
      if (op.w) target.w = Math.round(op.w)
      if (op.h) target.h = Math.round(op.h)
      return { ok: true, board: b }
    }
    case 'card': {
      const id = `C${b.nextCard++}`
      b.cards.push({ ...op.card, id })
      return { ok: true, board: b, created: id }
    }
    case 'template': {
      const key = op.key.trim().toLowerCase()
      if (!isTemplate(key)) return fail(`template: unknown template "${op.key}"`)
      b.template = key
      for (const name of TEMPLATES[key].categories) ensureCategory(b, name)
      return { ok: true, board: b }
    }
    case 'slide': {
      if (actor !== 'person') return fail('slide: only people save slides')
      const id = `P${b.nextSlide++}`
      b.slides.push({ ...op.slide, id })
      return { ok: true, board: b, created: id }
    }
    case 'slidetitle': {
      const sl = b.slides.find((x) => x.id === op.ref.toUpperCase())
      if (!sl) return fail(`slide: no such slide ${op.ref}`)
      const title = op.title.trim()
      if (!title || title.length > MAX_TEXT) return fail('slide: bad title')
      sl.title = title
      return { ok: true, board: b }
    }
    case 'cardset': {
      const c = resolveCard(b, op.ref)
      if (!c) return fail(`card: no such card ${op.ref}`)
      c.status = op.status
      if (op.html !== undefined) c.html = op.html
      c.error = op.error
      return { ok: true, board: b }
    }
  }
}

export type ChangeReason = 'op' | 'undo' | 'redo' | 'reset'
type Listener = (board: Board, reason: ChangeReason) => void

/** Board state with one undo stack shared by people and the model. */
export class Store {
  board: Board
  private past: Board[] = []
  private future: Board[] = []
  private listeners: Listener[] = []
  private touchedId?: string

  constructor(board: Board = emptyBoard()) {
    this.board = board
  }

  subscribe(fn: Listener): void {
    this.listeners.push(fn)
  }

  private emit(reason: ChangeReason): void {
    for (const fn of this.listeners) fn(this.board, reason)
  }

  apply(op: Op, actor: Actor, aliases?: Aliases): ApplyResult {
    const r = applyOp(this.board, op, actor, aliases)
    if (r.ok) {
      this.past.push(this.board)
      if (this.past.length > HISTORY) this.past.shift()
      this.future = []
      this.board = r.board
      if (r.touched) this.touchedId = r.touched
      this.emit('op')
    }
    return r
  }

  /** A person selected an item: "tick that" now means it. */
  touch(id: string): void {
    if (this.board.items.some((i) => i.id === id)) this.touchedId = id
  }

  /**
   * The item "tick that" means: the last one added, changed, ticked or selected, as long as it
   * is still on the board (undo can take it away).
   */
  get lastTouched(): string | undefined {
    const id = this.touchedId
    return id && this.board.items.some((i) => i.id === id) ? id : undefined
  }

  /** A wire-format line (strict) or, for people typing, loose text. */
  applyLine(line: string, actor: Actor, opts: { loose?: boolean; aliases?: Aliases; defaultCategory?: string } = {}): ApplyResult {
    const p = opts.loose ? parseLoose(line, opts.defaultCategory) : parseOp(line)
    if (!p.ok) return { ok: false, board: this.board, error: p.error }
    return this.apply(p.op, actor, opts.aliases)
  }

  undo(): boolean {
    const prev = this.past.pop()
    if (!prev) return false
    this.future.push(this.board)
    this.board = prev
    this.emit('undo')
    return true
  }

  redo(): boolean {
    const next = this.future.pop()
    if (!next) return false
    this.past.push(this.board)
    this.board = next
    this.emit('redo')
    return true
  }

  reset(board: Board = emptyBoard()): void {
    this.past.push(this.board)
    this.future = []
    this.board = board
    this.emit('reset')
  }
}

/**
 * Feeds a streamed model reply into the store: each line is applied the moment its newline
 * arrives. Bad lines are reported and skipped; the rest still apply.
 */
export class LineStream {
  private buf = ''
  readonly aliases: Aliases = new Map()
  readonly errors: { line: string; error: string }[] = []

  constructor(
    private store: Store,
    private actor: Actor = 'model',
    private onError?: (line: string, error: string) => void,
  ) {}

  push(chunk: string): void {
    this.buf += chunk
    let nl: number
    while ((nl = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, nl)
      this.buf = this.buf.slice(nl + 1)
      this.line(line)
    }
  }

  end(): void {
    if (this.buf.trim()) this.line(this.buf)
    this.buf = ''
  }

  private line(line: string): void {
    if (!line.trim()) return
    const r = this.store.applyLine(line, this.actor, { aliases: this.aliases })
    if (!r.ok) {
      this.errors.push({ line, error: r.error ?? 'error' })
      this.onError?.(line, r.error ?? 'error')
    }
  }
}
