/**
 * Templates (spec slice 5): the same items laid out as a priorities board, pros & cons, SWOT,
 * process or timeline instead of a mind map. A template fixes its categories and a layout shape;
 * the items themselves don't change, so switching back and forth loses nothing.
 */

export type TemplateKey = 'mindmap' | 'priorities' | 'proscons' | 'swot' | 'process' | 'timeline'

export type LayoutShape = 'radial' | 'columns' | 'grid' | 'sequence'

export interface Template {
  key: TemplateKey
  name: string
  shape: LayoutShape
  /** Categories that appear as soon as the template is chosen, in this order. */
  categories: string[]
  /** What the model is told about filing items on this template. */
  hint: string
  /** Spoken names, lower case. */
  says: string[]
}

export const TEMPLATES: Record<TemplateKey, Template> = {
  mindmap: {
    key: 'mindmap', name: 'Mind map', shape: 'radial', categories: [],
    hint: 'Group items into short categories of your choosing.',
    says: ['mind map', 'mindmap'],
  },
  priorities: {
    key: 'priorities', name: 'Priorities', shape: 'columns', categories: ['Next', 'Need from you', 'Done'],
    hint: 'File each item in Next (what happens next), Need from you (what someone else must provide) or Done.',
    says: ['priorities', 'priority board', 'priorities board', 'to do list', 'todo list'],
  },
  proscons: {
    key: 'proscons', name: 'Pros & cons', shape: 'columns', categories: ['Pros', 'Cons'],
    hint: 'File each point in Pros or Cons.',
    says: ['pros and cons', 'pros & cons', 'pros cons', 'pro and con', 'pros and cons list'],
  },
  swot: {
    key: 'swot', name: 'SWOT', shape: 'grid', categories: ['Strengths', 'Weaknesses', 'Opportunities', 'Threats'],
    hint: 'File each point in Strengths, Weaknesses (both inside the business), Opportunities or Threats (both outside it).',
    says: ['swot', 'swot analysis', 'swat', 'swot board'],
  },
  process: {
    key: 'process', name: 'Process', shape: 'sequence', categories: ['Steps'],
    hint: 'Each item is one step, in the order it happens, filed in Steps. Start each step with a verb.',
    says: ['process', 'flow', 'workflow', 'steps'],
  },
  timeline: {
    key: 'timeline', name: 'Timeline', shape: 'sequence', categories: ['Timeline'],
    hint: 'Each item is one moment, in time order, filed in Timeline. Start with the date or when, e.g. "March: launch shop".',
    says: ['timeline', 'time line', 'roadmap'],
  },
}

export function isTemplate(key: string): key is TemplateKey {
  return Object.prototype.hasOwnProperty.call(TEMPLATES, key)
}

/** A spoken or typed template name, e.g. "a SWOT", "pros and cons". */
export function templateFromWords(words: string): TemplateKey | undefined {
  const w = words.toLowerCase().replace(/[.!?,]+$/g, '').replace(/^(?:a|an|the|into|in|to)\s+/, '').replace(/^(?:a|an|the)\s+/, '').trim()
  if (isTemplate(w)) return w
  for (const t of Object.values(TEMPLATES)) if (t.says.includes(w)) return t.key
  return undefined
}

// ── layout ─────────────────────────────────────────────────────────────

export interface Pos {
  x: number
  y: number
  /** 1 = the node's box starts at x and grows right; -1 = it ends at x. Categories are centred. */
  side: 1 | -1
}

export interface LayoutCat {
  key: string
  /** Header width. */
  w: number
  items: { id: string; w: number }[]
}

const ROW = 48
const HEADER_GAP = 56
const COL_GAP = 70
const MIN_COL = 260
const TITLE_GAP = 80
/** Room for the tick to the right of an item. */
const TICK_ROOM = 40

/** Columns side by side (priorities, pros & cons): title on top, a header over each column. */
export function columnsLayout(cats: LayoutCat[]): Map<string, Pos> {
  const out = new Map<string, Pos>()
  const widths = cats.map(colWidth)
  const total = widths.reduce((a, w) => a + w, 0) + Math.max(0, cats.length - 1) * COL_GAP
  out.set('root', { x: 0, y: -TITLE_GAP, side: 1 })
  let left = -total / 2
  cats.forEach((c, i) => {
    placeColumn(out, c, left, widths[i], 0)
    left += widths[i] + COL_GAP
  })
  return out
}

/** Two columns of quadrants (SWOT). Extra categories continue the grid below. */
export function gridLayout(cats: LayoutCat[]): Map<string, Pos> {
  const out = new Map<string, Pos>()
  const leftCats = cats.filter((_, i) => i % 2 === 0), rightCats = cats.filter((_, i) => i % 2 === 1)
  const wl = Math.max(MIN_COL, ...leftCats.map(colWidth)), wr = Math.max(MIN_COL, ...rightCats.map(colWidth))
  const total = wl + COL_GAP + wr
  out.set('root', { x: 0, y: -TITLE_GAP, side: 1 })
  let top = 0
  for (let r = 0; r * 2 < cats.length; r++) {
    const pair = cats.slice(r * 2, r * 2 + 2)
    pair.forEach((c, k) => placeColumn(out, c, k === 0 ? -total / 2 : -total / 2 + wl + COL_GAP, k === 0 ? wl : wr, top))
    const rows = Math.max(1, ...pair.map((c) => c.items.length))
    top += HEADER_GAP + rows * ROW + COL_GAP / 2
  }
  return out
}

const PER_ROW = 4
const STEP_GAP = 70
const SEQ_ROW = 110

/**
 * Items in order, left to right, wrapping after four (process, timeline). Category headers are
 * not part of a sequence; they get no position and the renderer hides them.
 */
export function sequenceLayout(items: { id: string; w: number }[]): Map<string, Pos> {
  const out = new Map<string, Pos>()
  out.set('root', { x: 0, y: -TITLE_GAP - 10, side: 1 })
  const rows: { id: string; w: number }[][] = []
  for (let i = 0; i < items.length; i += PER_ROW) rows.push(items.slice(i, i + PER_ROW))
  rows.forEach((row, r) => {
    const total = row.reduce((a, it) => a + it.w, 0) + (row.length - 1) * STEP_GAP
    let x = -total / 2
    for (const it of row) {
      out.set(it.id, { x, y: r * SEQ_ROW + 20, side: 1 })
      x += it.w + STEP_GAP
    }
  })
  return out
}

function colWidth(c: LayoutCat): number {
  return Math.max(MIN_COL, c.w, ...c.items.map((i) => i.w + TICK_ROOM))
}

function placeColumn(out: Map<string, Pos>, c: LayoutCat, left: number, width: number, top: number): void {
  out.set(`cat:${c.key}`, { x: left + width / 2, y: top, side: 1 })
  c.items.forEach((it, k) => out.set(it.id, { x: left, y: top + HEADER_GAP + k * ROW, side: 1 }))
}
