import type { Store } from './board'
import { recognize, type Pt } from './recognize'
import type { Board, Shape } from './types'

/** How far outside a shape's edge a point still counts as on it, in canvas units. */
const HIT_SLOP = 6

/** The topmost shape under a point, by board geometry (no DOM). */
export function shapeAt(board: Board, p: Pt): Shape | undefined {
  for (let i = board.shapes.length - 1; i >= 0; i--) {
    const s = board.shapes[i]
    if (p.x >= s.x - HIT_SLOP && p.x <= s.x + s.w + HIT_SLOP && p.y >= s.y - HIT_SLOP && p.y <= s.y + s.h + HIT_SLOP) return s
  }
  return undefined
}

export interface PenResult {
  /** False when the stroke meant something the board refused (e.g. a duplicate link). */
  ok: boolean
  error?: string
  /** Id of the shape or link the stroke made. */
  created?: string
  /** A box or circle with no label yet: label it from what's said around `at`. */
  labelMe?: { id: string; kind: 'box' | 'circle'; at: number }
}

/**
 * Pen intake: a person's stroke on the canvas becomes a board change.
 * - an arrow from one shape to another links them;
 * - any other arrow, or a scribble, stays as freeform ink;
 * - a box or circle becomes an unlabelled shape that wants a label;
 * - a tap does nothing (the canvas handles selection).
 */
export function penStroke(store: Store, pts: Pt[], at: number): PenResult {
  const s = recognize(pts)
  if (s.kind === 'tap') return { ok: true }
  if (s.kind === 'arrow') {
    const a = shapeAt(store.board, s.from), b = shapeAt(store.board, s.to)
    if (a && b && a.id !== b.id) {
      const r = store.applyLine(`link ${a.id} -> ${b.id}`, 'person')
      return r.ok ? { ok: true, created: r.created } : { ok: false, error: r.error ?? 'could not link' }
    }
    const x = Math.min(s.from.x, s.to.x), y = Math.min(s.from.y, s.to.y)
    const path = `M ${(s.from.x - x).toFixed(1)} ${(s.from.y - y).toFixed(1)} L ${(s.to.x - x).toFixed(1)} ${(s.to.y - y).toFixed(1)}`
    const w = Math.max(1, Math.abs(s.to.x - s.from.x)), h = Math.max(1, Math.abs(s.to.y - s.from.y))
    const r = store.apply({ kind: 'shape', shape: { kind: 'freeform', x, y, w, h, path, drawnAt: at } }, 'person')
    return { ok: r.ok, error: r.error, created: r.created }
  }
  const r = store.apply({ kind: 'shape', shape: { ...s, drawnAt: at } }, 'person')
  if (!r.ok) return { ok: false, error: r.error }
  if (s.kind === 'box' || s.kind === 'circle') return { ok: true, created: r.created, labelMe: { id: r.created!, kind: s.kind, at } }
  return { ok: true, created: r.created }
}
