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
 * Looser shapes for a sketchy style (`look.sketch`). Set by the page when the style changes;
 * shapes drawn after that follow it.
 */
let sketchy = false
export function setSketch(on: boolean): void {
  sketchy = on
}

/** A slightly wobbly box from (x, y), w by h, drawn clockwise with a small overshoot at the end. */
export function roughRect(x: number, y: number, w: number, h: number, seed: number): string {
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

/** A horizontal S-curve from (x1, y1) to (x2, y2). */
export function connector(x1: number, y1: number, x2: number, y2: number): string {
  const mx = (x1 + x2) / 2
  return `M ${f(x1)} ${f(y1)} C ${f(mx)} ${f(y1)} ${f(mx)} ${f(y2)} ${f(x2)} ${f(y2)}`
}

/** A hand-drawn tick centred on (x, y). */
export function tickPath(x: number, y: number): string {
  return `M ${f(x - 8)} ${f(y - 1)} L ${f(x - 3)} ${f(y + 6)} L ${f(x + 9)} ${f(y - 9)}`
}
