/** Canvas geometry shared by the reducer (placement) and the renderer. */

export const CANVAS_W = 1600
export const CANVAS_H = 900
export const NODE_H = 76
const MARGIN = 36

export const ICONS = [
  'users', 'person', 'model', 'agent', 'file', 'folder', 'database', 'website', 'email',
  'chat', 'phone', 'calendar', 'money', 'settings', 'warning', 'lock', 'check',
] as const

export function validIcon(icon?: string): string | undefined {
  return icon && (ICONS as readonly string[]).includes(icon) ? icon : undefined
}

/** Node width from its label, without measuring text (the reducer has no DOM). */
export function nodeWidth(text: string, icon?: string): number {
  return Math.round(Math.min(400, Math.max(170, 52 + text.length * 13.5 + (icon ? 44 : 0))))
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export function overlaps(a: Rect, b: Rect, m = MARGIN): boolean {
  return a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m
}

function inside(r: Rect): boolean {
  return r.x >= 20 && r.y >= 20 && r.x + r.w <= CANVAS_W - 20 && r.y + r.h <= CANVAS_H - 20
}

/**
 * A free spot for a w x h box. Near an anchor: right, below, left, above, then further out.
 * Without one: spiral out from the middle. Falls back to the anchor's right if the canvas is full.
 */
export function freeSpot(w: number, h: number, taken: Rect[], near?: Rect): Rect {
  const ok = (r: Rect) => inside(r) && !taken.some((t) => overlaps(r, t))
  if (near) {
    const gapX = 90, gapY = 60
    for (let ring = 1; ring <= 4; ring++) {
      const cands: Rect[] = [
        { x: near.x + near.w + gapX * ring + (ring - 1) * w, y: near.y + (near.h - h) / 2, w, h },
        { x: near.x + (near.w - w) / 2, y: near.y + near.h + gapY * ring + (ring - 1) * h, w, h },
        { x: near.x - gapX * ring - ring * w, y: near.y + (near.h - h) / 2, w, h },
        { x: near.x + (near.w - w) / 2, y: near.y - gapY * ring - ring * h, w, h },
        { x: near.x + near.w + gapX * ring, y: near.y + near.h + gapY * ring, w, h },
        { x: near.x + near.w + gapX * ring, y: near.y - gapY * ring - h, w, h },
      ]
      for (const c of cands) if (ok(c)) return round(c)
    }
  }
  const cx = CANVAS_W / 2 - w / 2, cy = CANVAS_H / 2 - h / 2
  for (let r = 0; r < 1200; r += 40) {
    const steps = Math.max(1, Math.round((2 * Math.PI * r) / 60))
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * 2 * Math.PI
      const c = { x: cx + Math.cos(a) * r * 1.6, y: cy + Math.sin(a) * r * 0.9, w, h }
      if (ok(c)) return round(c)
    }
  }
  return round(near ? { x: Math.min(CANVAS_W - w - 20, near.x + near.w + 60), y: near.y, w, h } : { x: cx, y: cy, w, h })
}

function round(r: Rect): Rect {
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }
}

export function centre(r: Rect): { x: number; y: number } {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}
