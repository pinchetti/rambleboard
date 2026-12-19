/** Turns a pen stroke into a box, circle, arrow or freeform scribble. Pure geometry, no DOM. */

export interface Pt {
  x: number
  y: number
}

export type Stroke =
  | { kind: 'tap'; at: Pt }
  | { kind: 'box' | 'circle'; x: number; y: number; w: number; h: number }
  | { kind: 'arrow'; from: Pt; to: Pt }
  | { kind: 'freeform'; x: number; y: number; w: number; h: number; path: string }

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

export function pathLength(pts: Pt[]): number {
  let L = 0
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i])
  return L
}

export function recognize(pts: Pt[]): Stroke {
  if (pts.length < 2) return { kind: 'tap', at: pts[0] ?? { x: 0, y: 0 } }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of pts) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y)
  }
  const w = x1 - x0, h = y1 - y0, size = Math.max(w, h)
  const L = pathLength(pts)
  if (size < 12 || L < 16) return { kind: 'tap', at: pts[0] }

  const start = pts[0], end = pts[pts.length - 1]
  const gap = dist(start, end)
  const closed = gap < Math.max(30, 0.3 * size) && L > 2.2 * size

  if (!closed) {
    if (gap / L > 0.8) return { kind: 'arrow', from: start, to: end }
    return freeform(pts, x0, y0, w, h)
  }
  if (Math.min(w, h) < 14) return freeform(pts, x0, y0, w, h)

  // Compare how well the points fit the bounding rectangle's edges versus its inscribed ellipse.
  const cx = x0 + w / 2, cy = y0 + h / 2, rx = w / 2, ry = h / 2
  let rectErr = 0, ellErr = 0
  for (const p of pts) {
    const dEdge = Math.min(Math.abs(p.x - x0), Math.abs(p.x - x1), Math.abs(p.y - y0), Math.abs(p.y - y1))
    rectErr += dEdge / size
    const nx = (p.x - cx) / rx, ny = (p.y - cy) / ry
    ellErr += Math.abs(Math.sqrt(nx * nx + ny * ny) - 1) * Math.min(rx, ry) / size
  }
  rectErr /= pts.length
  ellErr /= pts.length
  if (Math.min(rectErr, ellErr) > 0.12) return freeform(pts, x0, y0, w, h)
  return { kind: rectErr <= ellErr ? 'box' : 'circle', x: x0, y: y0, w, h }
}

function freeform(pts: Pt[], x0: number, y0: number, w: number, h: number): Stroke {
  const path = pts.map((p, i) => `${i ? 'L' : 'M'} ${(p.x - x0).toFixed(1)} ${(p.y - y0).toFixed(1)}`).join(' ')
  return { kind: 'freeform', x: x0, y: y0, w: Math.max(w, 1), h: Math.max(h, 1), path }
}
