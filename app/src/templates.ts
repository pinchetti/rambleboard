/**
 * Templates (spec slice 5): the same items laid out as a priorities board, pros & cons, SWOT,
 * process or timeline instead of a mind map. A template fixes its categories and a layout shape;
 * the items themselves don't change, so switching back and forth loses nothing.
 */

export type TemplateKey = 'mindmap' | 'priorities' | 'proscons' | 'swot' | 'process' | 'timeline' | 'hierarchy' | 'graph'

export type LayoutShape = 'radial' | 'columns' | 'grid' | 'sequence' | 'tree' | 'graph'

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
  hierarchy: {
    key: 'hierarchy', name: 'Hierarchy', shape: 'tree', categories: [],
    hint: 'A tree read top to bottom, like an org chart: categories are the main branches under the title; put each detail under the item it belongs to (add "text" under #N, move #N under #M), up to 5 levels.',
    says: ['hierarchy', 'tree', 'tree diagram', 'org chart', 'organisation chart', 'organization chart', 'family tree', 'breakdown', 'structure'],
  },
  graph: {
    key: 'graph', name: 'Graph', shape: 'graph', categories: [],
    hint: 'A network, like Obsidian\'s graph: group items into categories as usual, put an item in more than one category with also #N in "Category", and join related items with link #A -> #B "label".',
    says: ['graph', 'network', 'graph view', 'network graph', 'web', 'knowledge graph', 'concept map'],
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
  /** How the line from the parent arrives (hierarchy): straight down, or off a rake beside a list. */
  link?: 'down' | 'rake'
}

export interface LayoutCat {
  key: string
  /** Header width. */
  w: number
  /** In reading order; depth 1 = straight under the header, deeper ones are indented. */
  items: { id: string; w: number; depth?: number }[]
}

/** How far each level below the first is indented in a column. */
export const INDENT = 28
const indent = (d = 1) => (d - 1) * INDENT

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
/** Long steps wrap sooner, so the words stay big enough to read. */
const MAX_SEQ_W = 1500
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
  let wide = 0
  for (const it of items) {
    const row = rows[rows.length - 1]
    if (row && row.length < PER_ROW && wide + STEP_GAP + it.w <= MAX_SEQ_W) {
      row.push(it)
      wide += STEP_GAP + it.w
    } else {
      rows.push([it])
      wide = it.w
    }
  }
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
  return Math.max(MIN_COL, c.w, ...c.items.map((i) => i.w + TICK_ROOM + indent(i.depth)))
}

function placeColumn(out: Map<string, Pos>, c: LayoutCat, left: number, width: number, top: number): void {
  out.set(`cat:${c.key}`, { x: left + width / 2, y: top, side: 1 })
  c.items.forEach((it, k) => out.set(it.id, { x: left + indent(it.depth), y: top + HEADER_GAP + k * ROW, side: 1 }))
}

export interface TreeNode {
  id: string
  w: number
  children: TreeNode[]
}

/** Height of one level of the tree, the gap between siblings, and a stacked list's indent and rows. */
const LEVEL = 100
const SIB = 28
const RAKE_IN = 26
const RAKE_ROW = 46
/** A parent with this many children, none with children of their own, lists them under itself. */
const STACK_AT = 4

/**
 * A hierarchy read top to bottom, like an org chart: the title at the top, the categories in a
 * row under it, and each level of items a row lower. A parent sits over the middle of its
 * children. A parent with STACK_AT or more childless children lists them in a column under
 * itself, joined by a rake, so a long team doesn't become one very wide row.
 */
export function treeLayout(rootW: number, cats: { key: string; w: number; items: TreeNode[] }[]): Map<string, Pos> {
  void rootW
  const out = new Map<string, Pos>()
  out.set('root', { x: 0, y: 0, side: 1 })
  type Node = { id: string; w: number; own: number; children: Node[]; item: boolean }
  const stacks = (n: Node) => n.children.length >= STACK_AT && n.children.every((c) => !c.children.length)
  const span = new Map<Node, number>()
  const size = (n: Node): number => {
    let w = n.own
    if (stacks(n)) w = Math.max(w, RAKE_IN + Math.max(...n.children.map((c) => (size(c), c.own))))
    else if (n.children.length) w = Math.max(w, n.children.reduce((t, c) => t + size(c), 0) + SIB * (n.children.length - 1))
    span.set(n, w)
    return w
  }
  // Place a subtree in [left, left + span] with its node at height y; returns the node's middle.
  const place = (n: Node, left: number, y: number): number => {
    const w = span.get(n)!
    let mid: number
    if (stacks(n)) {
      mid = left + n.own / 2
      n.children.forEach((c, k) => out.set(c.id, { x: left + RAKE_IN, y: y + LEVEL * 0.7 + k * RAKE_ROW, side: 1, link: 'rake' }))
    } else if (n.children.length) {
      const total = n.children.reduce((t, c) => t + span.get(c)!, 0) + SIB * (n.children.length - 1)
      let x = left + (w - total) / 2
      const mids = n.children.map((c) => {
        const m = place(c, x, y + LEVEL)
        x += span.get(c)! + SIB
        return m
      })
      mid = (mids[0] + mids[mids.length - 1]) / 2
    } else mid = left + w / 2
    if (n.item) out.set(n.id, { x: mid - n.w / 2, y, side: 1, link: out.get(n.id)?.link ?? 'down' })
    else out.set(n.id, { x: mid, y, side: 1, link: 'down' })
    return mid
  }
  const toNode = (t: TreeNode): Node => ({ id: t.id, w: t.w, own: t.w + TICK_ROOM / 2, item: true, children: t.children.map(toNode) })
  const tops: Node[] = cats.map((c) => ({ id: `cat:${c.key}`, w: c.w, own: c.w, item: false, children: c.items.map(toNode) }))
  const total = tops.reduce((t, c) => t + size(c), 0) + SIB * Math.max(0, tops.length - 1)
  let x = -total / 2
  const mids = tops.map((c) => {
    const m = place(c, x, LEVEL)
    x += span.get(c)! + SIB
    return m
  })
  // Centre the headings' row under the title.
  if (mids.length) {
    const shift = -(mids[0] + mids[mids.length - 1]) / 2
    for (const [k, p] of out) if (k !== 'root') p.x += shift
  }
  return out
}
