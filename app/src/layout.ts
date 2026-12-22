/**
 * Mind map layout: the title in the middle, categories alternating right and left, each
 * category's items in a column beside it. Pure function of the board order, so positions are
 * predictable; the renderer glides nodes between old and new positions instead of jumping.
 */

export interface Pos {
  x: number
  y: number
  /** 1 = right of the centre, -1 = left. Items anchor on the edge nearest their category. */
  side: 1 | -1
  /** How the line from the parent arrives (hierarchy): straight down, or off a rake beside a list. */
  link?: 'down' | 'rake' | 'straight'
}

export interface LayoutOpts {
  catX: number
  itemX: number
  row: number
  gap: number
}

export const DEFAULT_LAYOUT: LayoutOpts = { catX: 250, itemX: 420, row: 48, gap: 28 }

export interface CatInput {
  key: string
  items: string[]
  /** Depth of each item (1 = straight under the category); deeper ones step outwards. */
  depths?: number[]
}

const INDENT = 28

export function mindmapLayout(cats: CatInput[], o: LayoutOpts = DEFAULT_LAYOUT): Map<string, Pos> {
  const out = new Map<string, Pos>()
  out.set('root', { x: 0, y: 0, side: 1 })
  const sides: Record<'1' | '-1', CatInput[]> = { '1': [], '-1': [] }
  cats.forEach((c, i) => sides[i % 2 === 0 ? '1' : '-1'].push(c))

  for (const s of ['1', '-1'] as const) {
    const side = Number(s) as 1 | -1
    const list = sides[s]
    const heights = list.map((c) => Math.max(1, c.items.length) * o.row)
    const total = heights.reduce((a, h) => a + h, 0) + Math.max(0, list.length - 1) * o.gap
    let top = -total / 2
    list.forEach((c, i) => {
      const h = heights[i]
      out.set(`cat:${c.key}`, { x: side * o.catX, y: top + h / 2, side })
      c.items.forEach((id, k) => out.set(id, { x: side * (o.itemX + ((c.depths?.[k] ?? 1) - 1) * INDENT), y: top + (k + 0.5) * o.row, side }))
      top += h + o.gap
    })
  }
  return out
}
