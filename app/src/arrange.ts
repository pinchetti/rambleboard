/**
 * Arranging by hand (slice 15): where people put things on the map, laid over the automatic
 * layout, and what a drop means. Pure functions; the renderer draws and the board keeps.
 */
import { itemsInOrder } from './board'
import type { LayoutShape } from './templates'
import type { Pos } from './layout'
import type { Board, Pin } from './types'

/** Layouts where a thing can stay wherever it is put. In the others, items go to a place in a list. */
export const isFree = (shape: LayoutShape): boolean => shape === 'radial' || shape === 'tree' || shape === 'graph'

export interface Placed {
  pos: Map<string, Pos>
  /** Items out of their heading's column: placed by hand, or under one that was. */
  loose: Set<string>
}

/**
 * The automatic layout with people's placements over it. A heading's items keep their place
 * beside it; what sits under an item keeps its place by that item. `mirror`: things have an
 * outer side (the mind map), so a heading taken across the title turns its items round.
 */
export function applyPins(auto: Map<string, Pos>, b: Board, shape: LayoutShape, mirror: boolean): Placed {
  const pins = b.pins?.[shape]
  const loose = new Set<string>()
  if (!pins || !Object.keys(pins).length) return { pos: auto, loose }
  const pos = new Map(auto)
  /** How things beside a moved one move: from its automatic place to its final one, turned or not. */
  interface Shift { from: Pos; to: Pos; turn: 1 | -1 }
  for (const c of b.categories) {
    const key = `cat:${c.key}`
    const from = auto.get(key)
    if (!from) continue
    const pin = pins[key]
    const to: Pos = pin ? { ...from, x: pin.x, y: pin.y, side: mirror ? (pin.x < 0 ? -1 : 1) : from.side } : from
    pos.set(key, to)
    const heading: Shift = { from, to, turn: from.side === to.side ? 1 : -1 }
    const shifts = new Map<string, Shift>()
    for (const { item } of itemsInOrder(b, c.key)) {
      const a = auto.get(item.id)
      if (!a) continue
      const up = (item.parent && shifts.get(item.parent)) || heading
      const p = pins[item.id]
      const at: Pos = p
        ? { ...a, x: to.x + p.x * to.side, y: to.y + p.y, side: mirror ? ((to.side * p.s) as 1 | -1) : a.side }
        : { ...a, x: up.to.x + (a.x - up.from.x) * up.turn, y: up.to.y + (a.y - up.from.y), side: (a.side * up.turn) as 1 | -1 }
      pos.set(item.id, at)
      if (p || (item.parent && loose.has(item.parent))) loose.add(item.id)
      shifts.set(item.id, { from: a, to: at, turn: (a.side * at.side) as 1 | -1 })
    }
  }
  return { pos, loose }
}

/** The pin that puts an item's box, `w` wide, with its middle at `centre`, beside its heading. */
export function pinFor(centre: { x: number; y: number }, w: number, heading: Pos, mirror: boolean): Pin {
  const side = mirror && centre.x < heading.x ? -1 : 1
  const edge = centre.x - (side * w) / 2
  return { x: Math.round((edge - heading.x) * heading.side), y: Math.round(centre.y - heading.y), s: (side * heading.side) as 1 | -1 }
}

/** A heading and the items in its column, as they are on screen, without the ones being dragged. */
export interface DropCat {
  key: string
  /** The heading's middle and width. */
  x: number
  y: number
  w: number
  side: 1 | -1
  items: { id: string; x: number; y: number; w: number; side: 1 | -1 }[]
}

export interface Drop {
  category: string
  /** The item it goes in front of; null: last. */
  before: string | null
  /** Where to draw the mark that shows it. */
  mark: { x0: number; y0: number; x1: number; y1: number }
  /** Dropped on the heading itself. */
  onHeading?: boolean
}

const ROW = 48
/** From a heading's middle to its column, in the mind map. */
const TO_COLUMN = 170
const HEADER_GAP = 56

/** What dropping a box (its middle and width) here means: a place in a list, or null: it stays there. */
export function dropAt(shape: LayoutShape, cats: DropCat[], box: { x: number; y: number; w: number }, own: string): Drop | null {
  if (shape === 'sequence') return stepDrop(cats, box)
  if (!isFree(shape)) return columnDrop(cats, box, shape === 'grid')
  for (const c of cats) {
    if (Math.abs(box.x - c.x) > c.w / 2 + 6 || Math.abs(box.y - c.y) > 27) continue
    if (shape !== 'radial' && c.key === own) return null
    const w = c.w / 2 + 8
    return { category: c.key, before: null, onHeading: true, mark: { x0: c.x - w, y0: c.y + 30, x1: c.x + w, y1: c.y + 30 } }
  }
  if (shape !== 'radial') return null
  for (const c of cats) {
    const col = c.x + c.side * TO_COLUMN
    if (Math.abs(box.x - (c.side * box.w) / 2 - col) > 60) continue
    const top = c.items[0]?.y ?? c.y, end = c.items[c.items.length - 1]?.y ?? c.y
    if (box.y < top - ROW * 0.9 || box.y > end + ROW * 0.9) continue
    return inColumn(c, box.y, col, c.side, c.items.length ? end + ROW / 2 : c.y)
  }
  return null
}

function inColumn(c: DropCat, y: number, x: number, side: 1 | -1, endY: number): Drop {
  const next = c.items.find((r) => r.y > y)
  const at = next ? { x: next.x, y: next.y - ROW / 2 } : { x, y: endY }
  return { category: c.key, before: next?.id ?? null, mark: { x0: at.x, y0: at.y, x1: at.x + side * 160, y1: at.y } }
}

/** Columns and quadrants: the nearest one, however far. Side by side, only left and right count. */
function columnDrop(cats: DropCat[], box: { x: number; y: number }, stacked: boolean): Drop | null {
  let best: { c: DropCat; d: number } | undefined
  for (const c of cats) {
    const half = Math.max(130, c.w / 2)
    const bottom = c.items[c.items.length - 1]?.y ?? c.y + HEADER_GAP
    const dx = Math.max(0, Math.abs(box.x - c.x) - half)
    const dy = stacked ? Math.max(0, c.y - box.y, box.y - bottom) : 0
    const d = Math.hypot(dx, dy)
    if (!best || d < best.d) best = { c, d }
  }
  if (!best) return null
  const { c } = best
  const last = c.items[c.items.length - 1]
  return inColumn(c, box.y, last?.x ?? c.x - 130, 1, last ? last.y + ROW / 2 : c.y + HEADER_GAP - ROW / 2)
}

/** Steps in rows: before or after the nearest one. */
function stepDrop(cats: DropCat[], box: { x: number; y: number }): Drop | null {
  const steps = cats.flatMap((c) => c.items.map((it) => ({ ...it, category: c.key })))
  let near = 0
  const far = (s: { x: number; y: number; w: number }) => Math.abs(s.x + s.w / 2 - box.x) + Math.abs(s.y - box.y) * 4
  steps.forEach((s, i) => far(s) < far(steps[near]) && (near = i))
  const s = steps[near]
  if (!s) return null
  const first = box.x < s.x + s.w / 2
  const next = steps[near + 1]
  const x = first ? s.x - 14 : s.x + s.w + 14
  const mark = { x0: x, y0: s.y - 26, x1: x, y1: s.y + 26 }
  return { category: s.category, before: first ? s.id : next?.category === s.category ? next.id : null, mark }
}

/** A rectangle as fractions of the view. */
export interface Room {
  x: number
  y: number
  w: number
  h: number
}

/** The biggest space beside the cards; all of the view when they leave less than a third of it. */
export function freeRoom(cards: Room[]): Room {
  const all = { x: 0, y: 0, w: 1, h: 1 }
  if (!cards.length) return all
  const l = Math.min(...cards.map((c) => c.x)), t = Math.min(...cards.map((c) => c.y))
  const r = Math.max(...cards.map((c) => c.x + c.w)), b = Math.max(...cards.map((c) => c.y + c.h))
  const best = [
    { x: 0, y: 0, w: l, h: 1 },
    { x: r, y: 0, w: 1 - r, h: 1 },
    { x: 0, y: 0, w: 1, h: t },
    { x: 0, y: b, w: 1, h: 1 - b },
  ].reduce((a, c) => (Math.max(0, c.w) * Math.max(0, c.h) > Math.max(0, a.w) * Math.max(0, a.h) ? c : a))
  return Math.max(0, best.w) * Math.max(0, best.h) >= 1 / 3 ? best : all
}
