/**
 * The Graph view (slice 14, docs/graph.spec.md): the board laid out like Obsidian's graph. The
 * title, headings and items are nodes; lines join each item to its own and extra headings, a
 * nested item to its parent, and related items to each other. A spring model settles them:
 * every pair pushes apart, every line pulls to its length, everything leans gently to the middle.
 *
 * Pure and deterministic: the same board (and previous positions) always gives the same picture.
 * Given the previous positions it starts from them and runs a short, cool settle, so adding one
 * item moves what is already there only a little. Positions are box centres.
 */
import type { Board } from './types'

export interface XY {
  x: number
  y: number
}

const ROOT_H = 76
const CAT_H = 42
const ITEM_H = 36
/** Space kept between boxes. */
const PAD_X = 16
const PAD_Y = 12

const REPEL = 90_000
const GRAVITY = 0.012
const COLD_STEPS = 220
const WARM_STEPS = 50
const GOLDEN = Math.PI * (3 - Math.sqrt(5))

interface Spring {
  a: number
  b: number
  len: number
  k: number
}

const heightOf = (key: string) => (key === 'root' ? ROOT_H : key.startsWith('cat:') ? CAT_H : ITEM_H)

export function graphLayout(board: Board, width: (key: string) => number, previous?: Map<string, XY>): Map<string, XY> {
  const keys = ['root', ...board.categories.map((c) => `cat:${c.key}`), ...board.items.map((i) => i.id)]
  const index = new Map(keys.map((k, i) => [k, i]))
  const n = keys.length
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  const w = keys.map((k) => Math.max(width(k), 40))
  const h = keys.map(heightOf)
  const known = keys.map((k) => !!previous?.has(k))
  const warm = !!previous && known.filter(Boolean).length > n / 2

  // ── lines ──
  const springs: Spring[] = []
  const join = (a: string, b: string, len: number, k: number) => {
    const ia = index.get(a), ib = index.get(b)
    if (ia === undefined || ib === undefined || ia === ib) return
    springs.push({ a: ia, b: ib, len, k })
  }
  const ncat = board.categories.length
  const catRing = Math.max(260, 70 * ncat)
  for (const c of board.categories) join('root', `cat:${c.key}`, catRing, 0.02)
  const ids = new Set(board.items.map((i) => i.id))
  for (const it of board.items) {
    const nested = it.parent && ids.has(it.parent)
    join(it.id, `cat:${it.category}`, 130, nested ? 0.02 : 0.08)
    for (const k of it.also ?? []) join(it.id, `cat:${k}`, 130, 0.08)
    if (nested) join(it.id, it.parent!, 100, 0.08)
  }
  for (const r of board.relations ?? []) join(r.from, r.to, 170, 0.025)

  // ── where to start ──
  board.categories.forEach((c, i) => {
    const k = index.get(`cat:${c.key}`)!
    const p = previous?.get(`cat:${c.key}`)
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(ncat, 1)
    x[k] = p ? p.x : Math.cos(a) * catRing
    y[k] = p ? p.y : Math.sin(a) * catRing
  })
  const placedRound = new Map<string, number>()
  for (const it of board.items) {
    const k = index.get(it.id)!
    const p = previous?.get(it.id)
    if (p) {
      x[k] = p.x
      y[k] = p.y
      continue
    }
    // A new item starts beside what it hangs off: its parent, or the middle of its headings.
    const anchors = it.parent && ids.has(it.parent) ? [it.parent] : [`cat:${it.category}`, ...(it.also ?? [])].map((c) => (c.startsWith('cat:') ? c : `cat:${c}`))
    let ax = 0, ay = 0
    for (const a of anchors) {
      const ia = index.get(a)!
      ax += x[ia]
      ay += y[ia]
    }
    ax /= anchors.length
    ay /= anchors.length
    const j = placedRound.get(anchors[0]) ?? 0
    placedRound.set(anchors[0], j + 1)
    // Outwards from the middle, fanned by the golden angle so siblings don't start on top of each other.
    const out = Math.atan2(ay, ax) || 0
    const a = out + (j % 2 ? 1 : -1) * GOLDEN * Math.ceil(j / 2) * 0.5
    const r = 110 + 18 * j
    x[k] = ax + Math.cos(a) * r
    y[k] = ay + Math.sin(a) * r
  }

  // ── settle ──
  const fx = new Float64Array(n)
  const fy = new Float64Array(n)
  const steps = warm ? WARM_STEPS : COLD_STEPS
  for (let s = 0; s < steps; s++) {
    const cool = 1 - s / steps
    // How far a node may move this step: new nodes freely, nodes already placed only a little.
    const hot = warm ? 14 * cool + 0.5 : 40 * cool + 0.5
    const settled = warm ? 2.2 * cool + 0.1 : hot
    fx.fill(0)
    fy.fill(0)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = x[i] - x[j], dy = y[i] - y[j]
        let d2 = dx * dx + dy * dy
        if (d2 < 1) {
          // Exactly on top of each other: split them the same way every time.
          dx = (i - j) * 0.5 || 0.5
          dy = 0.3
          d2 = dx * dx + dy * dy
        }
        const d = Math.sqrt(d2)
        // Bigger boxes push harder.
        const f = (REPEL * ((w[i] + w[j]) / 240)) / Math.max(d2, 400)
        const ux = dx / d, uy = dy / d
        fx[i] += ux * f; fy[i] += uy * f
        fx[j] -= ux * f; fy[j] -= uy * f
      }
    }
    for (const sp of springs) {
      const dx = x[sp.b] - x[sp.a], dy = y[sp.b] - y[sp.a]
      const d = Math.hypot(dx, dy) || 1
      const f = sp.k * (d - sp.len)
      const ux = dx / d, uy = dy / d
      fx[sp.a] += ux * f; fy[sp.a] += uy * f
      fx[sp.b] -= ux * f; fy[sp.b] -= uy * f
    }
    for (let i = 1; i < n; i++) {
      // The title stays put in the middle (i = 0).
      fx[i] -= x[i] * GRAVITY
      fy[i] -= y[i] * GRAVITY
      const cap = known[i] ? settled : hot
      const m = Math.hypot(fx[i], fy[i])
      const step = m > cap ? cap / m : 1
      x[i] += fx[i] * step
      y[i] += fy[i] * step
    }
  }

  // ── no overlaps ──
  for (let pass = 0; pass < 200; pass++) {
    let moved = false
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const ox = (w[i] + w[j]) / 2 + PAD_X - Math.abs(x[i] - x[j])
        const oy = (h[i] + h[j]) / 2 + PAD_Y - Math.abs(y[i] - y[j])
        if (ox <= 0 || oy <= 0) continue
        moved = true
        // Push apart along whichever way is shorter; the title doesn't move.
        const wi = i === 0 ? 0 : j === 0 ? 1 : 0.5
        const wj = 1 - wi
        if (ox < oy) {
          const dir = x[i] < x[j] || (x[i] === x[j] && i < j) ? -1 : 1
          x[i] += dir * ox * wi
          x[j] -= dir * ox * wj
        } else {
          const dir = y[i] < y[j] || (y[i] === y[j] && i < j) ? -1 : 1
          y[i] += dir * oy * wi
          y[j] -= dir * oy * wj
        }
      }
    }
    if (!moved) break
  }

  const out = new Map<string, XY>()
  keys.forEach((k, i) => out.set(k, { x: Math.round(x[i] * 10) / 10, y: Math.round(y[i] * 10) / 10 }))
  return out
}
