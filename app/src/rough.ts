/** Hand-drawn shapes as SVG paths, seeded so a shape looks the same every time it's drawn. */

export function seedOf(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function rng(seed: number): () => number {
  let a = seed || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const f = (n: number) => n.toFixed(1)

/**
 * How lines are drawn, from the style: `hand` (a light wobble), `sketch` (looser, for
 * `look.sketch`), `crisp` (exact rounded boxes, smooth curves, for `look.crisp`) or `circuit`
 * (exact, for `look.circuit`). Set by the page when the style
 * changes; shapes drawn after that follow it.
 */
export type LineMode = 'hand' | 'sketch' | 'crisp' | 'circuit'
let mode: LineMode = 'hand'
let sketchy = false
export function setLines(m: LineMode): void {
  mode = m
  sketchy = m === 'sketch'
}
export const lineMode = (): LineMode => mode
/** Older name, kept for callers that only know sketchy or not. */
export function setSketch(on: boolean): void {
  setLines(on ? 'sketch' : 'hand')
}
export const linesFor = (look: { sketch?: boolean; circuit?: boolean; crisp?: boolean } | undefined): LineMode =>
  look?.circuit ? 'circuit' : look?.crisp ? 'crisp' : look?.sketch ? 'sketch' : 'hand'

/** Corner cut of a circuit-style box, and the corner radius of a trace. */
const CHAMFER = 7
const TRACE_R = 6
/** Corner radius of a crisp box. */
const ROUND = 8

/** A slightly wobbly box from (x, y), w by h, drawn clockwise with a small overshoot at the end. */
export function roughRect(x: number, y: number, w: number, h: number, seed: number): string {
  if (mode === 'crisp') {
    const c = Math.min(ROUND, w / 4, h / 4)
    const arc = (x2: number, y2: number) => `A ${f(c)} ${f(c)} 0 0 1 ${f(x2)} ${f(y2)}`
    return `M ${f(x + c)} ${f(y)} L ${f(x + w - c)} ${f(y)} ${arc(x + w, y + c)} L ${f(x + w)} ${f(y + h - c)} ${arc(x + w - c, y + h)} L ${f(x + c)} ${f(y + h)} ${arc(x, y + h - c)} L ${f(x)} ${f(y + c)} ${arc(x + c, y)} Z`
  }
  if (mode === 'circuit') {
    // Clean, with the corners cut off: a panel on a screen.
    const c = Math.min(CHAMFER, w / 4, h / 4)
    return `M ${f(x + c)} ${f(y)} L ${f(x + w - c)} ${f(y)} L ${f(x + w)} ${f(y + c)} L ${f(x + w)} ${f(y + h - c)} L ${f(x + w - c)} ${f(y + h)} L ${f(x + c)} ${f(y + h)} L ${f(x)} ${f(y + h - c)} L ${f(x)} ${f(y + c)} Z`
  }
  const r = rng(seed)
  const wob = sketchy ? 2.4 : 1
  const j = (a = 1.5) => (r() * 2 - 1) * a * wob
  const p = [
    [x + j(), y + j()],
    [x + w + j(), y + j()],
    [x + w + j(), y + h + j()],
    [x + j(), y + h + j()],
  ]
  const seg = (a: number[], b: number[]) => `Q ${f((a[0] + b[0]) / 2 + j(2))} ${f((a[1] + b[1]) / 2 + j(2))} ${f(b[0])} ${f(b[1])}`
  return `M ${f(p[0][0])} ${f(p[0][1])} ${seg(p[0], p[1])} ${seg(p[1], p[2])} ${seg(p[2], p[3])} ${seg(p[3], p[0])} L ${f(p[0][0] + 10 + j())} ${f(p[0][1] + j())}`
}

/**
 * A wobbly ellipse centred on (cx, cy), drawn as one stroke with a small overshoot. Sketchy, it
 * stops just short of where it began and drifts outward, so the ends don't quite meet.
 */
export function roughEllipse(cx: number, cy: number, rx: number, ry: number, seed: number): string {
  if (mode === 'circuit' || mode === 'crisp') {
    let d = ''
    for (let i = 0; i <= 48; i++) {
      const a = (Math.PI * 2 * i) / 48
      d += `${i ? 'L' : 'M'} ${f(cx + Math.cos(a) * rx)} ${f(cy + Math.sin(a) * ry)} `
    }
    return d.trim()
  }
  const r = rng(seed)
  const start = -Math.PI * 0.6
  const steps = 36
  const sweep = sketchy ? Math.PI * 2 - 0.22 - r() * 0.12 : Math.PI * 2 + 0.35
  const wobble = sketchy ? 0.035 : 0.025
  let d = ''
  for (let i = 0; i <= steps; i++) {
    const a = start + (sweep * i) / steps
    const drift = sketchy ? 0.96 + (0.1 * i) / steps : 1
    const k = drift * (1 + (r() * 2 - 1) * wobble)
    d += `${i ? 'L' : 'M'} ${f(cx + Math.cos(a) * rx * k)} ${f(cy + Math.sin(a) * ry * k)} `
  }
  return d.trim()
}

/**
 * A line from (x1, y1) to (x2, y2): a horizontal S-curve, or in the circuit look a trace that
 * runs across, down (or up) and across again, turning through small rounded 90° corners.
 */
export function connector(x1: number, y1: number, x2: number, y2: number): string {
  const mx = (x1 + x2) / 2
  if (mode === 'circuit') return trace(x1, y1, x2, y2, mx)
  return `M ${f(x1)} ${f(y1)} C ${f(mx)} ${f(y1)} ${f(mx)} ${f(y2)} ${f(x2)} ${f(y2)}`
}

/** Across to x = mx, then up or down, then across to the end. */
export function trace(x1: number, y1: number, x2: number, y2: number, mx: number): string {
  return rounded([[x1, y1], [mx, y1], [mx, y2], [x2, y2]])
}

/** A trace between two shapes: leaves along whichever axis is longer (across-down-across or down-across-down). */
export function traceBetween(x1: number, y1: number, x2: number, y2: number): string {
  if (Math.abs(x2 - x1) >= Math.abs(y2 - y1)) return trace(x1, y1, x2, y2, (x1 + x2) / 2)
  return traceDown(x1, y1, x2, y2)
}

/** Down (or up) to halfway, across, then down again. */
export function traceDown(x1: number, y1: number, x2: number, y2: number): string {
  const my = (y1 + y2) / 2
  return rounded([[x1, y1], [x1, my], [x2, my], [x2, y2]])
}

/** Straight runs through the points, each turn rounded with a small arc. Repeated or level points drop out. */
function rounded(raw: number[][]): string {
  const p: number[][] = []
  for (const q of raw) if (!p.length || Math.hypot(q[0] - p[p.length - 1][0], q[1] - p[p.length - 1][1]) > 0.01) p.push(q)
  // Drop middle points that don't turn (a level trace is one straight line).
  const pts = p.filter((q, i) => {
    if (i === 0 || i === p.length - 1) return true
    const a = p[i - 1], c = p[i + 1]
    return (q[0] - a[0]) * (c[1] - q[1]) - (q[1] - a[1]) * (c[0] - q[0]) !== 0
  })
  let d = `M ${f(pts[0][0])} ${f(pts[0][1])}`
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1]
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1])
    const r = Math.min(TRACE_R, l1 / 2, l2 / 2)
    const u1 = [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1], u2 = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2]
    // Turning clockwise on screen (y down) is sweep 1.
    const sweep = u1[0] * u2[1] - u1[1] * u2[0] > 0 ? 1 : 0
    d += ` L ${f(b[0] - u1[0] * r)} ${f(b[1] - u1[1] * r)} A ${f(r)} ${f(r)} 0 0 ${sweep} ${f(b[0] + u2[0] * r)} ${f(b[1] + u2[1] * r)}`
  }
  const z = pts[pts.length - 1]
  return `${d} L ${f(z[0])} ${f(z[1])}`
}

/** Post-it note colours (headings, slice 13): pale, so dark text reads on every one. */
export const NOTE_COLOURS = ['#fff59d', '#ffc1d9', '#b3e5fc', '#c8f2b8', '#ffd59e', '#e1ccff']

/**
 * A post-it note w by h centred on (0, 0): the paper with its bottom-right corner lifted, the
 * curl, and a small tilt in degrees, the same every time for the same seed.
 */
export function postIt(w: number, h: number, seed: number): { paper: string; curl: string; angle: number } {
  const r = rng(seed)
  const angle = Math.round((r() * 2 - 1) * 2.2 * 100) / 100
  const x0 = -w / 2, y0 = -h / 2, x1 = w / 2, y1 = h / 2
  const c = Math.min(18, h * 0.45)
  const paper = `M ${f(x0)} ${f(y0)} L ${f(x1)} ${f(y0)} L ${f(x1)} ${f(y1 - c)} Q ${f(x1 - c * 0.35)} ${f(y1 - c * 0.35)} ${f(x1 - c)} ${f(y1)} L ${f(x0)} ${f(y1)} Z`
  const curl = `M ${f(x1)} ${f(y1 - c)} Q ${f(x1 - c * 0.35)} ${f(y1 - c * 0.35)} ${f(x1 - c)} ${f(y1)} Q ${f(x1 - c * 0.2)} ${f(y1 - c * 0.15)} ${f(x1 - c * 0.15)} ${f(y1 - c * 0.85)} Z`
  return { paper, curl, angle }
}

/** A hand-drawn tick centred on (x, y). */
export function tickPath(x: number, y: number): string {
  return `M ${f(x - 8)} ${f(y - 1)} L ${f(x - 3)} ${f(y + 6)} L ${f(x + 9)} ${f(y - 9)}`
}
