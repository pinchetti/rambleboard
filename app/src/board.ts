import type { Actor, Board, Category, Item, Op } from './types'
import { parseLoose, parseOp } from './parse'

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
  return { title, categories: [], items: [], gone: {}, nextId: 1 }
}

/** #newN aliases a model gives new items within one streamed reply. */
export type Aliases = Map<string, string>

export interface ApplyResult {
  ok: boolean
  board: Board
  error?: string
  /** Id of the item an add created. */
  created?: string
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

export function resolveRef(b: Board, ref: string, aliases: Aliases): Resolved {
  let id = ref.toLowerCase()
  if (/^#new\d+$/.test(id)) {
    const real = aliases.get(id)
    if (!real) return { ok: false, error: `unknown alias ${ref}` }
    id = real
  }
  const item = b.items.find((i) => i.id === id)
  if (item) return { ok: true, item }
  if (b.gone[id]) return { ok: false, error: `stale: ${id} ${b.gone[id]}` }
  return { ok: false, error: `no such item ${id}` }
}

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
      return { ok: true, board: b, created: id }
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
      return { ok: true, board: b }
    }
    case 'rename': {
      const r = ref(op.ref)
      if (!r.ok) return fail(`rename: ${r.error}`)
      const text = op.text.trim()
      if (!text || text.length > MAX_TEXT) return fail('rename: bad text')
      r.item.text = text
      return { ok: true, board: b }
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
      return { ok: true, board: b }
    }
    case 'tick':
    case 'untick': {
      const r = ref(op.ref)
      if (!r.ok) return fail(`${op.kind}: ${r.error}`)
      r.item.ticked = op.kind === 'tick'
      r.item.tickedBy = op.kind === 'tick' ? actor : undefined
      return { ok: true, board: b }
    }
    case 'remove': {
      if (actor !== 'person') return fail('remove: refused, only people can remove items')
      const r = ref(op.ref)
      if (!r.ok) return fail(`remove: ${r.error}`)
      b.items = b.items.filter((i) => i.id !== r.item.id)
      b.gone[r.item.id] = 'was removed'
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
      this.emit('op')
    }
    return r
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
