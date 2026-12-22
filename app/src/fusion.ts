/**
 * Draw + speak: match unlabelled shapes to what was said around the moment they were drawn.
 * Window: from 3 s before the stroke ended to 4 s after it (spec section 6).
 */

export const BEFORE_MS = 3000
export const AFTER_MS = 4000

export interface Said {
  text: string
  start: number // ms, performance clock
  end: number
  /** Typed, so it is all there: nothing more to wait for. */
  typed?: boolean
}

export interface Drawn {
  id: string
  at: number
}

/** Phrases that overlap a shape's window, nearest first. */
export function speechFor(shape: Drawn, said: Said[]): Said[] {
  const lo = shape.at - BEFORE_MS, hi = shape.at + AFTER_MS
  const gap = (s: Said) => (s.end < shape.at ? shape.at - s.end : s.start > shape.at ? s.start - shape.at : 0)
  return said.filter((s) => s.end >= lo && s.start <= hi).sort((a, b) => gap(a) - gap(b))
}

/** A shape is ready to label once its window has closed, or a phrase in the window has arrived. */
export function ready(shape: Drawn, said: Said[], now: number): boolean {
  return now >= shape.at + AFTER_MS || speechFor(shape, said).length > 0
}

export function describe(shape: Drawn, kind: string, said: Said[]): string {
  const near = speechFor(shape, said)
  if (!near.length) return `${shape.id} (${kind}, unlabelled): nothing was said nearby`
  const parts = near.map((s) => {
    const dt = ((s.start - shape.at) / 1000).toFixed(1)
    return `"${s.text}" (speech started ${dt} s relative to the drawing)`
  })
  return `${shape.id} (${kind}, unlabelled): ${parts.join('; ')}`
}
