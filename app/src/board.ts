import type { Actor, Board, Card, Category, Item, Op, Shape } from './types'
import { TEXT_REF, parseLoose, parseOp } from './parse'
import { freeSpot, nodeWidth, NODE_H, validIcon } from './geometry'
import { isTemplate, TEMPLATES } from './templates'

export const OTHER = 'Other'
export const MAX_TEXT = 120
/** Levels of items under a category (a hierarchy deeper than this stops being readable). */
export const MAX_DEPTH = 5
/** Categories one item may belong to (slice 14), its own included. */
export const MAX_MEMBERSHIPS = 8
/** Longest relation label ("inherits from", "writes to"). */
export const MAX_RELATION = 30

/** Make `key` one of the item's extra categories (unless it is its own, or already one). */
function addMembership(item: Item, key: string): void {
  if (key === item.category || item.also?.includes(key)) return
  item.also = [...(item.also ?? []), key]
}
/** The item no longer belongs to `key` as an extra category. */
function dropMembership(item: Item, key: string): void {
  if (!item.also) return
  item.also = item.also.filter((k) => k !== key)
  if (!item.also.length) delete item.also
}

/** Items that belong to a category as an extra one, in board order (slice 14). */
export function alsoIn(b: Board, key: string): Item[] {
  return b.items.filter((i) => i.also?.includes(key))
}
const HISTORY = 500

/** Marks the model's own synthesis (an insight) wherever an item is shown (slice 12). */
export const SYNTH_MARK = '✦'

/** An item's text as shown: insights carry the mark. */
export function shownText(item: Pick<Item, 'text' | 'synth'>): string {
  return item.synth ? `${SYNTH_MARK} ${item.text}` : item.text
}

export function catKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

function norm(text: string): string {
  // "3. Banks lend" is the same item as "Banks lend".
  return text.trim().toLowerCase().replace(/^\d{1,2}[.)]\s+(?=\S)/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function emptyBoard(title = "What we're dealing with"): Board {
  return {
    title, template: 'mindmap', categories: [], items: [], shapes: [], links: [], relations: [], cards: [], slides: [], pins: {}, gone: {},
    nextId: 1, nextShape: 1, nextLink: 1, nextRelation: 1, nextCard: 1, nextSlide: 1,
  }
}

/** Boards saved by older versions lack the canvas, template and slide fields. A card half made when the page closed never arrives. */
export function upgradeBoard(b: Partial<Board>): Board {
  const board = { ...emptyBoard(), ...b } as Board
  if (!board.cards.some((c) => c.status === 'generating')) return board
  const cards = board.cards.map((c) => (c.status === 'generating' ? { ...c, status: 'failed' as const, error: 'the page was reloaded while it was being made' } : c))
  return { ...board, cards }
}

/** What a finished (or failed) card changes. */
export type CardResult = Pick<Card, 'status' | 'html' | 'error' | 'startedAt'>

/** The board with a card's result on it; the same board when that card isn't there. */
export function withCardResult(b: Board, id: string, prompt: string, result: CardResult): Board {
  // The prompt too: after an undo a new card can have the same id.
  const mine = (c: Card) => c.id === id && c.prompt === prompt
  return b.cards.some(mine) ? { ...b, cards: b.cards.map((c) => (mine(c) ? { ...c, ...result } : c)) } : b
}

/** Forget where something was put, in every layout. */
function unpin(b: Board, ref: string): void {
  for (const m of Object.values(b.pins)) if (m) delete m[ref]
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

const childrenOf = (b: Board, id: string) => b.items.filter((i) => i.parent === id)

/** An item and everything under it. */
function subtree(b: Board, id: string): Item[] {
  const out: Item[] = []
  const walk = (pid: string) => {
    for (const c of childrenOf(b, pid)) {
      out.push(c)
      walk(c.id)
    }
  }
  const top = b.items.find((i) => i.id === id)
  if (top) {
    out.push(top)
    walk(id)
  }
  return out
}

/** 1 for an item straight under its category, 2 for one under that, and so on. */
export function depthOf(b: Board, item: Item): number {
  let d = 1
  let p = item.parent
  while (p && d <= MAX_DEPTH + 1) {
    const up = b.items.find((i) => i.id === p)
    if (!up) break
    d++
    p = up.parent
  }
  return d
}

/** How many levels an item's branch spans (1 for a leaf). */
function heightOf(b: Board, id: string): number {
  const kids = childrenOf(b, id)
  return 1 + (kids.length ? Math.max(...kids.map((k) => heightOf(b, k.id))) : 0)
}

/**
 * A category's items in reading order: each parent followed by everything under it, with its
 * depth (1 = straight under the category). Items whose parent is missing count as top level.
 */
export function itemsInOrder(b: Board, category: string): { item: Item; depth: number }[] {
  const mine = b.items.filter((i) => i.category === category)
  const ids = new Set(mine.map((i) => i.id))
  const out: { item: Item; depth: number }[] = []
  const walk = (parent: string | undefined, depth: number) => {
    for (const it of mine) {
      const top = parent === undefined ? !it.parent || !ids.has(it.parent) : it.parent === parent
      if (!top) continue
      out.push({ item: it, depth })
      walk(it.id, depth + 1)
    }
  }
  walk(undefined, 1)
  return out
}

/** Every item in reading order: categories in board order, each one's tree depth-first. */
export function allInOrder(b: Board): { item: Item; depth: number }[] {
  const seen = new Set<string>()
  const out: { item: Item; depth: number }[] = []
  for (const c of b.categories) for (const e of itemsInOrder(b, c.key)) if (!seen.has(e.item.id)) (seen.add(e.item.id), out.push(e))
  for (const it of b.items) if (!seen.has(it.id)) out.push({ item: it, depth: 1 })
  return out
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
  // An item named by its exact text (slice 14: link and also lines), only when exactly one has it.
  if (ref.startsWith(TEXT_REF)) {
    const want = norm(ref.slice(TEXT_REF.length))
    const found = b.items.filter((i) => norm(i.text) === want)
    if (found.length === 1) return { ok: true, item: found[0] }
    return { ok: false, error: found.length ? `several items say "${ref.slice(TEXT_REF.length)}": use the id` : `no item says "${ref.slice(TEXT_REF.length)}"` }
  }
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

// ── labels: what a person can point at and link to a slide ──

/** Something on a board with text a person can point at: an item (`#3`), a heading (`cat:key`) or a canvas shape (`S3`). */
export interface Label {
  ref: string
  text: string
  /** The slide it opens. */
  link?: string
}

type Holder = { link?: string }

/** Every label holder on the board, in a fixed order: items, headings, shapes. */
function holders(b: Board): { ref: string; text: string; holder: Holder }[] {
  return [
    ...b.items.map((x) => ({ ref: x.id, text: x.text, holder: x as Holder })),
    ...b.categories.map((x) => ({ ref: `cat:${x.key}`, text: x.name, holder: x as Holder })),
    ...b.shapes.map((x) => ({ ref: x.id, text: x.label ?? '', holder: x as Holder })),
  ]
}

const asLabel = (h: { ref: string; text: string; holder: Holder }): Label => ({ ref: h.ref, text: h.text, ...(h.holder.link ? { link: h.holder.link } : {}) })

/** The thing a label ref names, for changing it; stale or unknown refs are refused. */
function findHolder(b: Board, ref: string, aliases: Aliases): { ok: true; holder: Holder } | { ok: false; error: string } {
  if (ref.startsWith('cat:')) {
    const c = b.categories.find((x) => x.key === catKey(ref.slice(4)))
    return c ? { ok: true, holder: c } : { ok: false, error: `no such heading ${ref}` }
  }
  if (/^S\d/i.test(ref)) {
    const s = resolveShape(b, ref, aliases)
    return s.ok ? { ok: true, holder: s.shape } : s
  }
  const r = resolveRef(b, ref, aliases)
  return r.ok ? { ok: true, holder: r.item } : r
}

/** Every label on the board that has text. */
export function labels(b: Board): Label[] {
  return holders(b).filter((h) => h.text).map(asLabel)
}

/** The label a ref names (as a renderer's `data-key` gives it), or null: unknown, or a shape without text. */
export function labelOf(b: Board, ref: string): Label | null {
  return labels(b).find((l) => l.ref === ref) ?? null
}

/** Refs of the labels that open `page` (for the pagelink op). */
export function linksTo(b: Board, page: string): string[] {
  return holders(b).filter((h) => h.holder.link === page).map((h) => h.ref)
}

/** Unlink every label that opens `page`, in place (for boards that aren't open, so there's no undo). */
export function unlinkAll(b: Board, page: string): void {
  for (const h of holders(b)) if (h.holder.link === page) delete h.holder.link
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
      let parent: Item | undefined
      if (op.under) {
        const u = ref(op.under)
        if (!u.ok) return fail(`add: ${u.error}`)
        if (depthOf(b, u.item) >= MAX_DEPTH) return fail(`add: ${u.item.id} is already ${MAX_DEPTH} levels deep`)
        parent = u.item
      }
      const catKeyOf = parent ? parent.category : ensureCategory(b, op.category?.trim() || OTHER).key
      const id = `#${b.nextId++}`
      b.items.push({ id, text, category: catKeyOf, ticked: false, notes: [], createdBy: actor, ...(parent ? { parent: parent.id } : {}), ...(op.synth ? { synth: true as const } : {}) })
      if (op.alias) aliases.set(op.alias, id)
      return { ok: true, board: b, created: id, touched: id }
    }
    case 'also':
    case 'leave': {
      const r = ref(op.ref)
      if (!r.ok) return fail(`${op.kind}: ${r.error}`)
      const name = op.category.trim()
      if (!name || name.length > 40) return fail(`${op.kind}: a heading is 1-40 characters`)
      if (op.kind === 'leave') {
        if (actor !== 'person') return fail('remove: refused, only people can remove an item from a category')
        const key = catKey(name)
        if (key === r.item.category) return fail(`remove: ${r.item.id} is filed in "${name}"; move it instead`)
        if (!r.item.also?.includes(key)) return fail(`remove: ${r.item.id} is not in "${name}"`)
        dropMembership(r.item, key)
        return { ok: true, board: b, touched: r.item.id }
      }
      const key = catKey(name)
      if (key === r.item.category || r.item.also?.includes(key)) return fail(`also: ${r.item.id} is already in "${name}"`)
      if (1 + (r.item.also?.length ?? 0) >= MAX_MEMBERSHIPS) return fail(`also: an item can be in at most ${MAX_MEMBERSHIPS} categories`)
      addMembership(r.item, ensureCategory(b, name).key)
      return { ok: true, board: b, touched: r.item.id }
    }
    case 'category':
      ensureCategory(b, op.name)
      return { ok: true, board: b }
    case 'title':
      b.title = op.text.trim()
      return { ok: true, board: b }
    case 'catrename': {
      const c = b.categories.find((x) => x.key === catKey(op.from))
      if (!c) return fail(`rename: no heading "${op.from}"`)
      const name = op.to.trim()
      if (!name || name.length > 40) return fail('rename: a heading is 1-40 characters')
      const key = catKey(name)
      if (key !== c.key && b.categories.some((x) => x.key === key)) return fail(`rename: there is already a heading "${name}"`)
      for (const it of b.items) {
        if (it.category === c.key) it.category = key
        if (it.also) it.also = it.also.map((k) => (k === c.key ? key : k))
      }
      for (const m of Object.values(b.pins)) {
        const pin = m?.[`cat:${c.key}`]
        if (!m || !pin || key === c.key) continue
        delete m[`cat:${c.key}`]
        m[`cat:${key}`] = pin
      }
      c.key = key
      c.name = name
      return { ok: true, board: b }
    }
    case 'newslide':
    case 'copy':
    case 'lens':
    case 'suggest':
    case 'askcard':
      return fail(`${op.kind}: that needs the deck, not one board`)
    case 'move': {
      const r = ref(op.ref)
      if (!r.ok) return fail(`move: ${r.error}`)
      // The item leaves its parent; everything under it comes along.
      const key = ensureCategory(b, op.category).key
      for (const it of subtree(b, r.item.id)) {
        it.category = key
        dropMembership(it, key)
      }
      delete r.item.parent
      unpin(b, r.item.id)
      return { ok: true, board: b, touched: r.item.id }
    }
    case 'nest': {
      const r = ref(op.ref)
      if (!r.ok) return fail(`move: ${r.error}`)
      const u = ref(op.under)
      if (!u.ok) return fail(`move: ${u.error}`)
      const branch = subtree(b, r.item.id)
      if (branch.some((i) => i.id === u.item.id)) return fail(`move: ${u.item.id} is ${u.item.id === r.item.id ? 'the same item' : `under ${r.item.id}`}`)
      if (depthOf(b, u.item) + heightOf(b, r.item.id) > MAX_DEPTH) return fail(`move: that would go deeper than ${MAX_DEPTH} levels`)
      r.item.parent = u.item.id
      for (const it of branch) {
        it.category = u.item.category
        dropMembership(it, it.category)
      }
      unpin(b, r.item.id)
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
      if (subtree(b, src.item.id).some((i) => i.id === dst.item.id)) return fail(`merge: ${dst.item.id} is under ${src.item.id}`)
      dst.item.notes.push(src.item.text, ...src.item.notes)
      // What sat under the merged item now sits under the one it merged into.
      for (const c of childrenOf(b, src.item.id)) {
        c.parent = dst.item.id
        for (const it of subtree(b, c.id)) it.category = dst.item.category
      }
      // Memberships and relations go with it, minus any that would now repeat or point at itself.
      for (const k of [src.item.category, ...(src.item.also ?? [])]) addMembership(dst.item, k)
      for (const rel of b.relations) {
        if (rel.from === src.item.id) rel.from = dst.item.id
        if (rel.to === src.item.id) rel.to = dst.item.id
      }
      const seen = new Set<string>()
      b.relations = b.relations.filter((rel) => {
        const pair = `${rel.from}>${rel.to}`
        const keep = rel.from !== rel.to && !seen.has(pair)
        if (keep) seen.add(pair)
        else b.gone[rel.id] = `was merged into ${dst.item.id}`
        return keep
      })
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
      } else if (id.startsWith('R')) {
        if (!b.relations.some((r) => r.id === id)) return fail(`remove: no such relation ${id}`)
        b.relations = b.relations.filter((r) => r.id !== id)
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
        // Removing one item never takes others with it: what was under it moves up a level.
        for (const c of childrenOf(b, r.item.id)) {
          if (r.item.parent) c.parent = r.item.parent
          else delete c.parent
        }
        b.items = b.items.filter((i) => i.id !== r.item.id)
        // Its relations go with it.
        for (const rel of b.relations.filter((x) => x.from === r.item.id || x.to === r.item.id)) b.gone[rel.id] = 'was removed'
        b.relations = b.relations.filter((x) => x.from !== r.item.id && x.to !== r.item.id)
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
      // #3 is an item; #new1 is whatever this reply made under that alias (an item or a canvas node).
      const isItem = (r: string) => r.startsWith(TEXT_REF) || (r.startsWith('#') && !(aliases.get(r) ?? r).startsWith('S'))
      if (isItem(op.from) || isItem(op.to)) {
        if (!isItem(op.from) || !isItem(op.to)) return fail('link: an item can only link to another item')
        const x = ref(op.from)
        if (!x.ok) return fail(`link: ${x.error}`)
        const y = ref(op.to)
        if (!y.ok) return fail(`link: ${y.error}`)
        if (x.item.id === y.item.id) return fail('link: an item cannot link to itself')
        const label = op.label?.trim() ?? ''
        if (label.length > MAX_RELATION) return fail(`link: a label is at most ${MAX_RELATION} characters`)
        const existing = b.relations.find((r) => r.from === x.item.id && r.to === y.item.id)
        if (existing) {
          if (existing.label || !label) return fail(`link: ${existing.id} already joins ${x.item.id} -> ${y.item.id}`)
          existing.label = label
          return { ok: true, board: b, touched: existing.id }
        }
        const id = `R${b.nextRelation++}`
        b.relations.push({ id, from: x.item.id, to: y.item.id, label, createdBy: actor })
        return { ok: true, board: b, created: id }
      }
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
    case 'pin': {
      if (actor !== 'person') return fail('place: only people move things')
      let key = op.ref
      if (key.startsWith('cat:')) {
        if (!b.categories.some((c) => `cat:${c.key}` === key)) return fail(`place: no such heading ${key}`)
      } else {
        const r = ref(key)
        if (!r.ok) return fail(`place: ${r.error}`)
        key = r.item.id
      }
      const m = (b.pins[op.shape] ??= {})
      if (op.pin) m[key] = { ...op.pin }
      else delete m[key]
      if (!Object.keys(m).length) delete b.pins[op.shape]
      return { ok: true, board: b }
    }
    case 'tidy':
      if (actor !== 'person') return fail('tidy: only people move things')
      delete b.pins[op.shape]
      return { ok: true, board: b }
    case 'order': {
      if (actor !== 'person') return fail('order: only people reorder things')
      const r = ref(op.ref)
      if (!r.ok) return fail(`order: ${r.error}`)
      const branch = subtree(b, r.item.id)
      let next: Item | undefined
      if (op.before) {
        const n = ref(op.before)
        if (!n.ok) return fail(`order: ${n.error}`)
        next = n.item
        if (branch.some((i) => i.id === next!.id)) return fail(`order: ${next.id} is ${next.id === r.item.id ? 'the same item' : `under ${r.item.id}`}`)
        if (depthOf(b, next) - 1 + heightOf(b, r.item.id) > MAX_DEPTH) return fail(`order: that would go deeper than ${MAX_DEPTH} levels`)
      }
      const key = next?.category ?? ensureCategory(b, op.category).key
      const look = (x: Board) => JSON.stringify([itemsInOrder(x, key).map((e) => [e.item.id, e.depth]), Object.values(x.pins).some((m) => m?.[r.item.id])])
      const before = look(board)
      b.items = b.items.filter((i) => i !== r.item)
      b.items.splice(next ? b.items.indexOf(next) : b.items.length, 0, r.item)
      if (next?.parent) r.item.parent = next.parent
      else delete r.item.parent
      for (const it of branch) {
        it.category = key
        dropMembership(it, key)
      }
      unpin(b, r.item.id)
      if (look(b) === before) return fail('order: already there')
      return { ok: true, board: b, touched: r.item.id }
    }
    case 'catorder': {
      if (actor !== 'person') return fail('order: only people reorder things')
      const at = (k: string) => b.categories.findIndex((c) => `cat:${c.key}` === k)
      const from = at(op.ref)
      if (from < 0 || (op.before && at(op.before) < 0)) return fail(`order: no such heading ${from < 0 ? op.ref : op.before}`)
      if (op.before === op.ref) return fail('order: already there')
      const [c] = b.categories.splice(from, 1)
      const to = op.before ? at(op.before) : b.categories.length
      if (to === from) return fail('order: already there')
      b.categories.splice(to, 0, c)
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
    case 'pagelink': {
      if (actor !== 'person') return fail('link: only people link slides')
      const page = op.page?.trim().toUpperCase() || null
      if (page !== null && !/^P\d+$/.test(page)) return fail(`link: bad slide ${op.page}`)
      const t = findHolder(b, op.ref, aliases)
      if (!t.ok) return fail(`link: ${t.error}`)
      if (page) t.holder.link = page
      else delete t.holder.link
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

export type ChangeReason = 'op' | 'undo' | 'redo' | 'reset' | 'load'

/** A board's undo and redo stacks, kept while another slide is open. */
export interface History {
  past: Board[]
  future: Board[]
}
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

  /**
   * A card asked for earlier has arrived (or failed). It isn't a step to undo: the card is put
   * right on every board in the undo stack, so undo never shows it half made.
   */
  settleCard(id: string, prompt: string, result: CardResult): void {
    const fix = (b: Board) => withCardResult(b, id, prompt, result)
    this.past = this.past.map(fix)
    this.future = this.future.map(fix)
    const now = fix(this.board)
    if (now === this.board) return
    this.board = now
    this.emit('op')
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

  /**
   * Open another board (another slide) with its own undo history. Returns this board's
   * history, to hand back when it is opened again.
   */
  swap(board: Board, history: History = { past: [], future: [] }): History {
    const old = { past: this.past, future: this.future }
    this.past = history.past
    this.future = history.future
    this.board = board
    this.touchedId = undefined
    this.emit('load')
    return old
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
