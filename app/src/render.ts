import type { Board, Op } from './types'
import { applyPins, dropAt, isFree, pinFor, type Drop, type DropCat, type Room } from './arrange'
import { AnimQueue, TICK_MS, type Task } from './anim'
import { drawn, drawTask, svg, undrawn, writeTask, markLink } from './hand'
import { mindmapLayout, type Pos } from './layout'
import { graphLayout, type XY as GraphXY } from './graph'
import { TEMPLATES, columnsLayout, gridLayout, sequenceLayout, treeLayout, type LayoutCat, type TreeNode } from './templates'
import { allInOrder, itemsInOrder, shownText } from './board'
import { HIGHLIGHTERS, NOTE_COLOURS, connector, connectorDown, headingMode, highlightRing, lineMode, postIt, rake, roughEllipse, roughRect, seedOf, speechBubble, tickPath, traceDown, underline } from './rough'
import { iconHeading, iconize } from './iconWords'

const GLIDE_MS = 400
const ITEM_H = 36
const ITEM_PAD = 14
const CAT_H = 42
const CAT_PAD = 20
const ROOT_PAD = 34
const ROOT_RY = 38
const FRESH_MS = 2000
const AUTO_TICK_MS = 5000

type Kind = 'root' | 'cat' | 'item'
interface XY {
  x: number
  y: number
}

interface NodeView {
  key: string
  kind: Kind
  g: SVGGElement
  shape: SVGPathElement
  text: SVGTextElement
  /** A heading drawn as a post-it (slice 13): its paper and curled corner. */
  note?: { paper: SVGPathElement; curl: SVGPathElement }
  /** A heading ringed in highlighter (Leather notebook). */
  hl?: SVGPathElement
  /** A heading drawn as a speech bubble (Rambleboard), and which way its tail points: to the title. */
  bubble?: boolean
  tail?: { x: 1 | -1; up: boolean }
  /** How the line from the parent arrives in a hierarchy (top to bottom); unset: from the side. */
  link?: 'down' | 'rake' | 'straight'
  tick?: SVGPathElement
  conn?: SVGPathElement
  parent: string | null
  label: string
  ticked: boolean
  w: number
  side: 1 | -1
  cur: XY
  from: XY
  to: XY
  t0: number
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** Draws the board as an animated mind map. Diffs each new board against what's on screen. */
export class MindMapRenderer {
  readonly queue = new AnimQueue()
  private nodes = new Map<string, NodeView>()
  private connLayer: SVGGElement
  private flowLayer: SVGGElement
  private flows: SVGPathElement[] = []
  /** Item ids in order, when the template is a process or timeline. */
  private sequence: string[] = []
  private seqKind: 'arrow' | 'line' = 'arrow'
  /** Slice 14: lines to an item's extra headings, and relations between items, over any layout. */
  private relLayer: SVGGElement
  /** Relation labels sit above the boxes, so a box never hides one. */
  private labelLayer: SVGGElement
  private members = new Map<string, { el: SVGPathElement; item: string; cat: string }>()
  private rels = new Map<string, { el: SVGPathElement; tag: SVGGElement; pill: SVGRectElement; text: SVGTextElement; from: string; to: string }>()
  /** The Graph view's last positions (centres), so the next layout starts from them. */
  private graphPrev: Map<string, GraphXY> | undefined
  private nodeLayer: SVGGElement
  private measureEl: SVGTextElement
  private view = { x: -600, y: -320, w: 1200, h: 640 }
  private target = { ...this.view }
  private selected: string | null = null
  /** Words shown as icons (slice 13). Only how the board is shown: the board keeps its words. */
  private icons = false
  onSelect: (key: string | null) => void = () => {}
  /** Something was dragged and dropped (slice 15): the change to make to the board. */
  onArrange: (op: Op) => void = () => {}
  private board: Board | null = null
  /** Where the last render put everything, and which items are out of their column. */
  private placed = new Map<string, Pos>()
  private loose = new Set<string>()
  private drag: { key: string; sx: number; sy: number; moved: boolean; from: Map<string, XY>; drop: Drop | null } | null = null
  private dropLine: SVGPathElement
  /** The part of the view the map keeps to; cards may cover the rest. */
  private room: Room = { x: 0, y: 0, w: 1, h: 1 }

  constructor(private root: SVGSVGElement) {
    this.connLayer = svg('g', { class: 'conns' })
    this.flowLayer = svg('g', { class: 'flows' })
    this.relLayer = svg('g', { class: 'rels' })
    this.labelLayer = svg('g', { class: 'rel-labels' })
    const defs = svg('defs')
    const marker = svg('marker', { id: 'rb-arrow', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' })
    marker.append(svg('path', { d: 'M 1 1 L 9 5 L 1 9', class: 'flow-head' }))
    // The pad at each end of a circuit trace (look.circuit puts it on connectors).
    const via = svg('marker', { id: 'rb-via', viewBox: '0 0 10 10', refX: '5', refY: '5', markerWidth: '5', markerHeight: '5' })
    via.append(svg('circle', { cx: '5', cy: '5', r: '3.2', class: 'via' }))
    defs.append(marker, via)
    root.append(defs)
    this.nodeLayer = svg('g', { class: 'nodes' })
    this.measureEl = svg('text', { class: 'measure', x: '-9999', y: '-9999' })
    root.append(this.connLayer, this.flowLayer, this.relLayer, this.nodeLayer, this.labelLayer, this.measureEl)
    this.dropLine = svg('path', { class: 'drop-line' })
    root.append(this.dropLine)
    root.addEventListener('pointerdown', (e) => {
      if (e.target === root) this.onSelect(null)
    })
    window.addEventListener('pointermove', (e) => this.dragMove(e))
    window.addEventListener('pointerup', (e) => this.dragEnd(e))
    window.addEventListener('pointercancel', () => this.dragEnd(null))
    this.applyView()
  }

  set reduced(v: boolean) {
    this.queue.reduced = v
    this.root.classList.toggle('reduced', v)
  }

  setIcons(on: boolean): void {
    this.icons = on
  }

  /** A label as shown: with the Icons switch on, words that have an icon become it. */
  private shown(kind: Kind, text: string): string {
    if (!this.icons || kind === 'root') return text
    return kind === 'cat' ? iconHeading(text) : iconize(text)
  }

  private measure(text: string, kind: Kind | 'item iconic'): number {
    this.measureEl.setAttribute('class', `measure label ${kind}`)
    this.measureEl.textContent = text
    return this.measureEl.getComputedTextLength()
  }

  // ── geometry ─────────────────────────────────────────────────────────

  private size(n: NodeView, label: string): void {
    // An item that is all icons is drawn bigger, so the picture reads from across the room.
    const big = n.kind === 'item' && this.icons && !/[\p{L}\p{N}]/u.test(label)
    n.text.classList.toggle('iconic', big)
    const t = this.measure(label, big ? 'item iconic' : n.kind)
    n.w = n.kind === 'item' ? t + ITEM_PAD * 2 : n.kind === 'cat' ? Math.max(t + CAT_PAD * 2, n.note ? CAT_H * 2.2 : 0) : t + ROOT_PAD * 2
  }

  private geometry(n: NodeView): void {
    const seed = seedOf(n.key + n.label)
    if (n.kind === 'root') {
      n.shape.setAttribute('d', roughEllipse(0, 0, n.w / 2, ROOT_RY, seed))
      n.text.setAttribute('x', '0')
      n.text.setAttribute('y', '8')
      n.text.setAttribute('text-anchor', 'middle')
    } else if (n.kind === 'cat') {
      const under = n.g.classList.contains('underline')
      n.shape.setAttribute(
        'd',
        n.bubble
          ? speechBubble(n.w, CAT_H, n.tail?.x ?? n.side, 0, 0, 14, n.tail?.up)
          : under
            ? underline(-n.w / 2 + CAT_PAD - 4, n.w / 2 - CAT_PAD + 4, 14, seed)
            : roughRect(-n.w / 2, -CAT_H / 2, n.w, CAT_H, seed),
      )
      n.hl?.setAttribute('d', highlightRing(n.w, CAT_H, seedOf(n.key)))
      n.text.setAttribute('x', '0')
      n.text.setAttribute('y', '7')
      n.text.setAttribute('text-anchor', 'middle')
      if (n.note) {
        const p = postIt(n.w, CAT_H, seedOf(n.key))
        const turn = `rotate(${p.angle})`
        n.note.paper.setAttribute('d', p.paper)
        n.note.curl.setAttribute('d', p.curl)
        for (const el of [n.note.paper, n.note.curl, n.text, n.shape]) el.setAttribute('transform', turn)
      }
    } else {
      const x0 = n.side === 1 ? 0 : -n.w
      n.shape.setAttribute('d', roughRect(x0, -ITEM_H / 2, n.w, ITEM_H, seed))
      n.text.setAttribute('x', String(x0 + ITEM_PAD))
      n.text.setAttribute('y', n.text.classList.contains('iconic') ? '9' : '6')
      n.text.setAttribute('text-anchor', 'start')
      n.tick?.setAttribute('d', tickPath(n.side === 1 ? n.w + 20 : -n.w - 20, 0))
    }
  }

  /** A node's middle, left edge and half height (hierarchy lines run between top and bottom edges). */
  private midX(n: NodeView): number {
    return n.kind === 'item' ? n.cur.x + (n.side * n.w) / 2 : n.cur.x
  }
  private leftX(n: NodeView): number {
    return n.kind === 'item' ? (n.side === 1 ? n.cur.x : n.cur.x - n.w) : n.cur.x - n.w / 2
  }
  private halfH(n: NodeView): number {
    return n.kind === 'root' ? ROOT_RY : n.kind === 'cat' ? CAT_H / 2 : ITEM_H / 2
  }

  /** Where this node's incoming line ends, and where outgoing lines start. */
  private inPoint(n: NodeView): XY {
    if (n.kind === 'cat') return { x: n.cur.x - n.side * (n.w / 2), y: n.cur.y }
    return { x: n.cur.x, y: n.cur.y }
  }
  private outPoint(n: NodeView, side: 1 | -1): XY {
    // Items are drawn from their anchor outwards; categories and the title are centred.
    if (n.kind === 'item') return { x: n.cur.x + n.side * n.w, y: n.cur.y }
    return { x: n.cur.x + side * (n.w / 2), y: n.cur.y }
  }

  // ── node lifecycle ───────────────────────────────────────────────────

  private create(key: string, kind: Kind, label: string, parent: string | null): NodeView {
    // data-* let an exported deck replay the drawing in order (deckPlayer.ts).
    const g = svg('g', { class: `node ${kind}`, 'data-key': key })
    const shape = svg('path', { class: 'shape', pathLength: '1' })
    const text = svg('text', { class: `label ${kind}` })
    // Headings as the style asks: post-its, a highlighter ring, a speech bubble or a plain box.
    // A circuit board keeps its frames.
    let note: NodeView['note'], hl: SVGPathElement | undefined
    const look = kind === 'cat' && lineMode() !== 'circuit' ? headingMode() : 'plain'
    if (look === 'postit') {
      note = { paper: svg('path', { class: 'postit' }), curl: svg('path', { class: 'curl' }) }
      g.classList.add('note')
      g.append(note.paper, note.curl)
    } else if (look === 'highlight') {
      hl = svg('path', { class: 'hl' })
      g.append(hl)
    } else if (look === 'bubble') g.classList.add('bubble')
    else if (look === 'underline') g.classList.add('underline')
    g.append(shape, text)
    g.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      this.onSelect(key)
      this.dragStart(e, key)
    })
    this.nodeLayer.append(g)
    let conn: SVGPathElement | undefined
    if (parent) {
      conn = svg('path', { class: `conn ${kind}`, pathLength: '1', 'data-for': key })
      this.connLayer.append(conn)
    }
    const n: NodeView = {
      key, kind, g, shape, text, note, hl, bubble: look === 'bubble', conn, parent, label, ticked: false, w: 0, side: 1,
      cur: { x: 0, y: 0 }, from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, t0: 0,
    }
    this.size(n, label)
    this.geometry(n)
    this.nodes.set(key, n)
    return n
  }

  /** Forget everything on screen at once: another slide's board is about to be drawn. */
  clear(): void {
    this.queue.flush()
    for (const n of this.nodes.values()) {
      n.g.remove()
      n.conn?.remove()
    }
    this.nodes.clear()
    for (const f of this.flows) f.remove()
    this.flows = []
    for (const m of this.members.values()) m.el.remove()
    this.members.clear()
    for (const r of this.rels.values()) {
      r.el.remove()
      r.tag.remove()
    }
    this.rels.clear()
    this.graphPrev = undefined
    this.selected = null
    this.stopDrag()
  }

  private hide(n: NodeView): void {
    n.g.style.opacity = '0'
    n.text.textContent = ''
    undrawn(n.shape)
    if (n.conn) undrawn(n.conn)
  }

  private showAll(n: NodeView): void {
    n.g.style.opacity = '1'
    n.text.textContent = n.label
    drawn(n.shape)
    if (n.conn) drawn(n.conn)
  }

  private writeTask(n: NodeView, label: string, rewrite: boolean): Task {
    return writeTask(n.text, label, () => {
      n.g.style.opacity = '1'
      if (rewrite) {
        n.label = label
        this.size(n, label)
        this.geometry(n)
        undrawn(n.shape)
      }
    })
  }

  private fresh(n: NodeView): void {
    n.g.classList.add('fresh')
    window.setTimeout(() => n.g.classList.remove('fresh'), FRESH_MS)
  }

  private enter(n: NodeView, instant: boolean): void {
    if (instant) {
      this.showAll(n)
      return
    }
    this.hide(n)
    const tasks: Task[] = [this.writeTask(n, n.label, false), drawTask(() => n.shape)]
    if (n.conn) tasks.push(drawTask(() => n.conn, { end: () => n.kind === 'item' && this.fresh(n) }))
    this.queue.push(...tasks)
  }

  private setTick(n: NodeView, ticked: boolean, auto: boolean, instant: boolean): void {
    n.ticked = ticked
    if (!ticked) {
      n.tick?.remove()
      n.tick = undefined
      return
    }
    if (!n.tick) {
      n.tick = svg('path', { class: 'tick', pathLength: '1' })
      n.g.append(n.tick)
      this.geometry(n)
    }
    const el = n.tick
    el.classList.toggle('auto', auto)
    const clearAuto = () => {
      if (auto) window.setTimeout(() => el.classList.remove('auto'), AUTO_TICK_MS)
    }
    if (instant) {
      drawn(el)
      clearAuto()
      return
    }
    undrawn(el)
    this.queue.push(drawTask(() => el, { duration: TICK_MS, end: clearAuto }))
  }

  private leave(n: NodeView): void {
    this.nodes.delete(n.key)
    n.g.classList.add('leaving')
    n.conn?.classList.add('leaving')
    window.setTimeout(() => {
      n.g.remove()
      n.conn?.remove()
    }, 320)
  }

  /** New words on a node that is already there: at once, or written in by the hand. */
  private relabel(n: NodeView, label: string, instant: boolean): void {
    if (instant) {
      n.label = label
      this.size(n, label)
      this.geometry(n)
      this.showAll(n)
    } else this.queue.push(this.writeTask(n, label, true), drawTask(() => n.shape))
  }

  // ── reconcile ────────────────────────────────────────────────────────

  /** Bring the screen in line with the board. instant = no animation (undo, redo, reload). */
  render(board: Board, instant = false): void {
    this.board = board
    const live = new Set<string>(['root'])

    const root = this.nodes.get('root')
    if (!root) this.enter(this.create('root', 'root', board.title, null), instant)
    else if (root.label !== board.title) {
      if (instant) {
        root.label = board.title
        this.size(root, root.label)
        this.geometry(root)
        this.showAll(root)
      } else this.queue.push(this.writeTask(root, board.title, true), drawTask(() => root.shape))
    }

    board.categories.forEach((c, i) => {
      const key = `cat:${c.key}`
      live.add(key)
      const label = this.shown('cat', c.name)
      let n = this.nodes.get(key)
      if (!n) this.enter((n = this.create(key, 'cat', label, 'root')), instant)
      else if (n.label !== label) this.relabel(n, label, instant)
      const colour = NOTE_COLOURS[i % NOTE_COLOURS.length]
      if (n.note && n.note.paper.getAttribute('fill') !== colour) for (const el of [n.note.paper, n.note.curl]) el.setAttribute('fill', colour)
      const ink = HIGHLIGHTERS[i % HIGHLIGHTERS.length]
      if (n.hl && n.hl.getAttribute('stroke') !== ink) n.hl.setAttribute('stroke', ink)
      markLink(n.g, c.link)
    })

    // In a hierarchy an item hangs off its parent item; elsewhere every item hangs off its category.
    const shape = (TEMPLATES[board.template] ?? TEMPLATES.mindmap).shape
    const tree = shape === 'tree' || shape === 'graph'
    const ids = new Set(board.items.map((i) => i.id))
    for (const it of board.items) {
      live.add(it.id)
      const parent = tree && it.parent && ids.has(it.parent) ? it.parent : `cat:${it.category}`
      let n = this.nodes.get(it.id)
      const label = this.shown('item', shownText(it))
      if (!n) {
        n = this.create(it.id, 'item', label, parent)
        if (it.synth) n.g.classList.add('synth')
        this.enter(n, instant)
      } else {
        n.parent = parent
        if (n.label !== label) this.relabel(n, label, instant)
      }
      if (n.ticked !== it.ticked) this.setTick(n, it.ticked, it.tickedBy === 'model', instant)
      markLink(n.g, it.link)
    }

    for (const n of [...this.nodes.values()]) if (!live.has(n.key)) this.leave(n)
    if (this.selected && !this.nodes.has(this.selected)) this.select(null)

    const mirror = shape === 'radial'
    const { pos, loose } = isFree(shape) ? applyPins(this.layout(board), board, shape, mirror) : { pos: this.layout(board), loose: new Set<string>() }
    this.placed = pos
    this.loose = loose
    const now = performance.now()
    for (const n of this.nodes.values()) {
      const p = pos.get(n.key)
      n.g.classList.toggle('unplaced', !p)
      if (p) this.setTarget(n, p, now, pos.get('root'))
    }
    this.syncExtras(board, instant)
    this.drawExtras()
    this.fitCamera()
  }

  // ── memberships and relations (slice 14) ─────────────────────────────

  /** Make or drop the lines for extra headings and relations to match the board. */
  private syncExtras(board: Board, instant: boolean): void {
    const appear = (el: SVGPathElement) => {
      if (instant || this.queue.reduced) drawn(el)
      else {
        undrawn(el)
        this.queue.push(drawTask(() => el))
      }
    }
    const colourOf = new Map(board.categories.map((c, i) => [c.key, HIGHLIGHTERS[i % HIGHLIGHTERS.length]]))
    const wantM = new Set<string>()
    for (const it of board.items)
      for (const k of it.also ?? []) {
        const key = `${it.id} cat:${k}`
        wantM.add(key)
        let m = this.members.get(key)
        if (!m) {
          const el = svg('path', { class: 'member', pathLength: '1', 'data-for': key })
          this.relLayer.prepend(el)
          m = { el, item: it.id, cat: `cat:${k}` }
          this.members.set(key, m)
          appear(el)
        }
        m.el.style.setProperty('--member', colourOf.get(k) ?? 'currentColor')
      }
    for (const [k, m] of this.members) if (!wantM.has(k)) (m.el.remove(), this.members.delete(k))

    const wantR = new Set<string>()
    for (const r of board.relations ?? []) {
      wantR.add(r.id)
      let v = this.rels.get(r.id)
      if (!v) {
        const el = svg('path', { class: 'rel', pathLength: '1', 'data-for': r.id, 'marker-end': 'url(#rb-arrow)' })
        const tag = svg('g', { class: 'rel-label', 'data-for': r.id })
        const pill = svg('rect', { rx: '9', ry: '9', height: '20' })
        const text = svg('text', { 'text-anchor': 'middle', y: '4.5' })
        tag.append(pill, text)
        this.relLayer.append(el)
        this.labelLayer.append(tag)
        v = { el, tag, pill, text, from: r.from, to: r.to }
        this.rels.set(r.id, v)
        appear(el)
      }
      v.from = r.from
      v.to = r.to
      if (v.text.textContent !== r.label) {
        v.text.textContent = r.label
        this.measureEl.setAttribute('class', 'measure rel-label')
        this.measureEl.textContent = r.label
        const tw = r.label ? this.measureEl.getComputedTextLength() + 16 : 0
        v.pill.setAttribute('width', tw.toFixed(1))
        v.pill.setAttribute('x', (-tw / 2).toFixed(1))
      }
      v.tag.style.display = r.label ? '' : 'none'
    }
    for (const [k, v] of this.rels) if (!wantR.has(k)) (v.el.remove(), v.tag.remove(), this.rels.delete(k))
  }

  /** A node's box centre and half size, where it is now. */
  private box(n: NodeView): { x: number; y: number; hw: number; hh: number } {
    return { x: this.midX(n), y: n.cur.y, hw: n.w / 2, hh: this.halfH(n) }
  }

  /** Where the line from the middle of box `b` towards (tx, ty) leaves its edge, plus a gap. */
  private edge(b: { x: number; y: number; hw: number; hh: number }, tx: number, ty: number, gap: number): XY {
    const dx = tx - b.x, dy = ty - b.y
    if (!dx && !dy) return { x: b.x, y: b.y }
    const s = Math.min(dx ? (b.hw + gap) / Math.abs(dx) : Infinity, dy ? (b.hh + gap) / Math.abs(dy) : Infinity)
    return { x: b.x + dx * Math.min(s, 1), y: b.y + dy * Math.min(s, 1) }
  }

  private drawExtras(): void {
    for (const m of this.members.values()) {
      const a = this.nodes.get(m.item), c = this.nodes.get(m.cat)
      const off = !a || !c || a.g.classList.contains('unplaced') || c.g.classList.contains('unplaced')
      m.el.style.display = off ? 'none' : ''
      if (off) continue
      const ba = this.box(a), bc = this.box(c)
      const p = this.edge(ba, bc.x, bc.y, 2), q = this.edge(bc, ba.x, ba.y, 2)
      m.el.setAttribute('d', `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${q.x.toFixed(1)} ${q.y.toFixed(1)}`)
    }
    for (const r of this.rels.values()) {
      const a = this.nodes.get(r.from), b = this.nodes.get(r.to)
      const off = !a || !b || a.g.classList.contains('unplaced') || b.g.classList.contains('unplaced')
      r.el.style.display = off ? 'none' : ''
      r.tag.style.visibility = off ? 'hidden' : ''
      if (off) continue
      const ba = this.box(a), bb = this.box(b)
      // Bowed outwards, away from the title, so it doesn't lie along the tree's lines or vanish
      // between two neighbours in one column.
      const mx = (ba.x + bb.x) / 2, my = (ba.y + bb.y) / 2
      const dx = bb.x - ba.x, dy = bb.y - ba.y
      const len = Math.hypot(dx, dy) || 1
      const bow = Math.max(36, Math.min(90, len * 0.35))
      const title = this.nodes.get('root')?.cur ?? { x: 0, y: 0 }
      const nx = -dy / len, ny = dx / len
      const far = (k: number) => Math.hypot(mx + nx * k - title.x, my + ny * k - title.y)
      const sgn = far(bow) >= far(-bow) ? 1 : -1
      // Across a column the bow also has to clear the boxes' own width.
      const clear = Math.abs(dx) < Math.max(ba.hw, bb.hw) ? Math.max(ba.hw, bb.hw) * 0.9 : 0
      let cx = mx + nx * sgn * (bow + clear), cy = my + ny * sgn * (bow + clear)
      let p = this.edge(ba, cx, cy, 3), q = this.edge(bb, cx, cy, 6)
      // Between rows of steps: through the gap between them, not along a row and over its words.
      if (this.sequence.length && Math.abs(dy) > 1) {
        const down = Math.sign(dy)
        p = { x: ba.x, y: ba.y + down * (ba.hh + 3) }
        q = { x: bb.x, y: bb.y - down * (bb.hh + 6) }
        cx = (p.x + q.x) / 2
        cy = (p.y + q.y) / 2
      }
      r.el.setAttribute('d', `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`)
      const { x: lx, y: ly } = this.labelSpot(p, { x: cx, y: cy }, q, Number(r.pill.getAttribute('width')) / 2)
      r.tag.setAttribute('transform', `translate(${lx.toFixed(1)} ${ly.toFixed(1)})`)
    }
  }

  /** Where a connection's label goes: the middle of its line, or the nearest place along it that covers no words. */
  private labelSpot(p: XY, c: XY, q: XY, hw: number): XY {
    const at = (t: number) => ({ x: (1 - t) ** 2 * p.x + 2 * t * (1 - t) * c.x + t * t * q.x, y: (1 - t) ** 2 * p.y + 2 * t * (1 - t) * c.y + t * t * q.y })
    const boxes = [...this.nodes.values()].filter((n) => !n.g.classList.contains('unplaced')).map((n) => this.box(n))
    const clear = (s: XY) => boxes.every((b) => Math.abs(b.x - s.x) >= b.hw + hw || Math.abs(b.y - s.y) >= b.hh + 10)
    for (const off of [0, -26, 26])
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
        const s = at(t)
        s.y += off
        if (clear(s)) return s
      }
    return at(0.5)
  }

  /** Positions for the board's template. Nodes left out (e.g. headers in a process) are hidden. */
  private layout(board: Board): Map<string, Pos> {
    const t = TEMPLATES[board.template] ?? TEMPLATES.mindmap
    this.root.classList.toggle('flat', t.shape !== 'radial' && t.shape !== 'tree' && t.shape !== 'graph')
    this.sequence = []
    if (t.shape === 'graph') {
      const w = (key: string) => this.nodes.get(key)?.w ?? 0
      const centres = graphLayout(board, w, this.graphPrev)
      this.graphPrev = centres
      const pos = new Map<string, Pos>()
      for (const [k, c] of centres) {
        const item = k.startsWith('#')
        pos.set(k, { x: item ? c.x - w(k) / 2 : c.x, y: c.y, side: 1, link: k === 'root' ? undefined : 'straight' })
      }
      return pos
    }
    if (t.shape === 'radial') {
      return mindmapLayout(
        board.categories.map((c) => {
          const order = itemsInOrder(board, c.key)
          return { key: c.key, items: order.map((e) => e.item.id), depths: order.map((e) => e.depth) }
        }),
      )
    }
    const width = (key: string) => this.nodes.get(key)?.w ?? 0
    if (t.shape === 'sequence') {
      const order = allInOrder(board).map((e) => e.item.id)
      this.sequence = order
      this.seqKind = t.key === 'timeline' ? 'line' : 'arrow'
      return sequenceLayout(order.map((id) => ({ id, w: width(id) })))
    }
    if (t.shape === 'tree') {
      const cats = board.categories.map((c) => {
        const order = itemsInOrder(board, c.key)
        const nodes = new Map<string, TreeNode>(order.map((e) => [e.item.id, { id: e.item.id, w: width(e.item.id), children: [] }]))
        const tops: TreeNode[] = []
        for (const e of order) {
          const n = nodes.get(e.item.id)!
          const p = e.depth > 1 && e.item.parent ? nodes.get(e.item.parent) : undefined
          if (p) p.children.push(n)
          else tops.push(n)
        }
        return { key: c.key, w: width(`cat:${c.key}`), items: tops }
      })
      return treeLayout(width('root'), cats)
    }
    // The template's own categories first, in its order (even when empty); then any others with items.
    const own = t.categories.map((n) => n.trim().toLowerCase().replace(/\s+/g, ' '))
    const ordered = [
      ...own.map((k) => board.categories.find((c) => c.key === k)).filter((c) => !!c),
      ...board.categories.filter((c) => !own.includes(c.key) && board.items.some((i) => i.category === c.key)),
    ]
    const cats: LayoutCat[] = ordered.map((c) => ({
      key: c.key,
      w: width(`cat:${c.key}`),
      items: itemsInOrder(board, c.key).map((e) => ({ id: e.item.id, w: width(e.item.id), depth: e.depth })),
    }))
    return t.shape === 'grid' ? gridLayout(cats) : columnsLayout(cats)
  }

  private setTarget(n: NodeView, p: Pos, now: number, title: Pos = { x: 0, y: 0, side: 1 }): void {
    if (this.drag?.moved && this.drag.from.has(n.key)) return // it is in someone's hand
    const isNew = n.t0 === 0
    // A bubble's tail points back to the title.
    const tail = n.bubble ? { x: (p.x < title.x ? -1 : 1) as 1 | -1, up: p.y > title.y + 4 } : undefined
    n.link = p.link
    if (n.side !== p.side || n.tail?.x !== tail?.x || n.tail?.up !== tail?.up) {
      // Turning an item round changes which edge its place is measured from: keep the box still.
      if (n.kind === 'item' && n.side !== p.side && n.t0) n.cur = { x: n.cur.x + n.side * n.w, y: n.cur.y }
      n.side = p.side
      n.tail = tail
      this.geometry(n)
    }
    if (isNew) {
      n.cur = { x: p.x, y: p.y }
      n.from = { ...n.cur }
      n.to = { ...n.cur }
      n.t0 = now - GLIDE_MS
      n.g.setAttribute('transform', `translate(${p.x} ${p.y})`)
      return
    }
    if (n.to.x === p.x && n.to.y === p.y) return
    n.from = { ...n.cur }
    n.to = { x: p.x, y: p.y }
    n.t0 = now
  }

  select(key: string | null): void {
    if (this.selected) this.nodes.get(this.selected)?.g.classList.remove('selected')
    this.selected = key
    if (key) this.nodes.get(key)?.g.classList.add('selected')
  }

  // ── camera ───────────────────────────────────────────────────────────

  private fitCamera(): void {
    if (this.drag?.moved) return
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const n of this.nodes.values()) {
      if (n.g.classList.contains('unplaced')) continue
      const { x, y } = n.to
      let l = x - n.w / 2, r = x + n.w / 2, hh = n.kind === 'root' ? ROOT_RY : 24
      if (n.kind === 'item') {
        l = n.side === 1 ? x : x - n.w - 36
        r = n.side === 1 ? x + n.w + 36 : x
      }
      x0 = Math.min(x0, l); x1 = Math.max(x1, r)
      y0 = Math.min(y0, y - hh); y1 = Math.max(y1, y + hh)
    }
    if (!isFinite(x0)) return
    const pad = 60
    const all = this.room.w === 1 && this.room.h === 1
    let w = Math.max(all ? 1100 : 700, x1 - x0 + pad * 2) / this.room.w
    let h = Math.max(all ? 600 : 400, y1 - y0 + pad * 2) / this.room.h
    const rect = this.root.getBoundingClientRect()
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 16 / 9
    if (w / h > aspect) h = w / aspect
    else w = h * aspect
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    this.target = { x: cx - (this.room.x + this.room.w / 2) * w, y: cy - (this.room.y + this.room.h / 2) * h, w, h }
  }

  /** Keep to this part of the view (slice 15: beside the cards). */
  setRoom(r: Room): void {
    this.room = r
    this.fitCamera()
  }

  // ── dragging (slice 15) ──────────────────────────────────────────────

  private get shape() {
    return (TEMPLATES[this.board?.template ?? 'mindmap'] ?? TEMPLATES.mindmap).shape
  }

  /** Map units per screen pixel. */
  private perPixel(): number {
    const r = this.root.getBoundingClientRect()
    return r.width && r.height ? Math.max(this.view.w / r.width, this.view.h / r.height) : 1
  }

  private dragStart(e: PointerEvent, key: string): void {
    if (e.button !== 0 || !this.board || key === 'root') return
    // In columns and steps the headings have their places; the list reorders them.
    if (key.startsWith('cat:') && !isFree(this.shape)) return
    this.drag = { key, sx: e.clientX, sy: e.clientY, moved: false, from: new Map(), drop: null }
  }

  /** What moves with it: a heading's items; what sits under an item, unless that was placed by itself. */
  private carried(key: string): string[] {
    const b = this.board!
    if (key.startsWith('cat:')) return [key, ...b.items.filter((i) => `cat:${i.category}` === key).map((i) => i.id)]
    const pins = b.pins?.[this.shape] ?? {}
    const out = new Set([key])
    const item = b.items.find((i) => i.id === key)
    for (const { item: it } of item ? itemsInOrder(b, item.category) : []) if (it.parent && out.has(it.parent) && !pins[it.id]) out.add(it.id)
    return [...out]
  }

  private dragMove(e: PointerEvent): void {
    const d = this.drag
    if (!d) return
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return
      d.moved = true
      for (const k of this.carried(d.key)) {
        const n = this.nodes.get(k)
        if (!n) continue
        d.from.set(k, { ...n.cur })
        n.g.classList.add('held')
      }
      this.root.classList.add('dragging')
      this.target = { ...this.view }
    }
    const k = this.perPixel()
    const dx = (e.clientX - d.sx) * k, dy = (e.clientY - d.sy) * k
    for (const [key, at] of d.from) {
      const n = this.nodes.get(key)
      if (!n) continue
      n.cur = { x: at.x + dx, y: at.y + dy }
      n.from = { ...n.cur }
      n.to = { ...n.cur }
      n.g.setAttribute('transform', `translate(${n.cur.x.toFixed(1)} ${n.cur.y.toFixed(1)})`)
    }
    d.drop = d.key.startsWith('#') ? this.dropHere(d.key) : null
    const m = d.drop?.mark
    if (m) this.dropLine.setAttribute('d', `M ${m.x0.toFixed(1)} ${m.y0.toFixed(1)} L ${m.x1.toFixed(1)} ${m.y1.toFixed(1)}`)
    else this.dropLine.removeAttribute('d')
  }

  /** What letting go of an item here would do: a place in a list, or null for "it stays here". */
  private dropHere(key: string): Drop | null {
    const n = this.nodes.get(key), b = this.board!
    const own = b.items.find((i) => i.id === key)?.category
    if (!n || !own) return null
    const held = this.drag!.from
    const cats: DropCat[] = []
    for (const c of b.categories) {
      const h = this.nodes.get(`cat:${c.key}`), hp = this.placed.get(`cat:${c.key}`)
      if (!hp && this.shape !== 'sequence') continue
      const items = itemsInOrder(b, c.key).flatMap(({ item }) => {
        const p = this.placed.get(item.id), v = this.nodes.get(item.id)
        return p && v && !held.has(item.id) && !this.loose.has(item.id) ? [{ id: item.id, x: p.x, y: p.y, w: v.w, side: p.side }] : []
      })
      cats.push({ key: c.key, x: hp?.x ?? 0, y: hp?.y ?? 0, w: h?.w ?? 0, side: hp?.side ?? 1, items })
    }
    return dropAt(this.shape, cats, { x: this.midX(n), y: n.cur.y, w: n.w }, own)
  }

  private dragEnd(e: PointerEvent | null): void {
    const d = this.drag
    if (!d) return
    if (!d.moved) return void (this.drag = null)
    if (e) this.dragMove(e)
    const n = this.nodes.get(d.key), b = this.board
    const drop = d.drop
    this.stopDrag()
    if (e && n && b) {
      const own = b.items.find((i) => i.id === d.key)
      const heading = own && this.placed.get(`cat:${own.category}`)
      if (drop) {
        const name = b.categories.find((c) => c.key === drop.category)?.name
        if (name) this.onArrange({ kind: 'order', ref: d.key, category: name, before: drop.before })
      } else if (d.key.startsWith('cat:')) {
        this.onArrange({ kind: 'pin', ref: d.key, shape: this.shape, pin: { x: Math.round(n.cur.x), y: Math.round(n.cur.y), s: 1 } })
      } else if (heading && isFree(this.shape)) {
        this.onArrange({ kind: 'pin', ref: d.key, shape: this.shape, pin: pinFor({ x: this.midX(n), y: n.cur.y }, n.w, heading, this.shape === 'radial') })
      }
    }
    // Whatever came of it, everything glides to where the board says it is.
    if (this.board) this.render(this.board)
  }

  private stopDrag(): void {
    for (const k of this.drag?.from.keys() ?? []) this.nodes.get(k)?.g.classList.remove('held')
    this.drag = null
    this.root.classList.remove('dragging')
    this.dropLine.removeAttribute('d')
  }

  private applyView(): void {
    const v = this.view
    this.root.setAttribute('viewBox', `${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`)
  }

  // ── per frame ────────────────────────────────────────────────────────

  frame(dt: number, now: number): void {
    this.queue.step(dt)
    for (const n of this.nodes.values()) {
      const t = Math.min(1, (now - n.t0) / GLIDE_MS)
      if (t < 1 || n.cur.x !== n.to.x || n.cur.y !== n.to.y) {
        const e = this.queue.reduced ? 1 : ease(t)
        n.cur = { x: n.from.x + (n.to.x - n.from.x) * e, y: n.from.y + (n.to.y - n.from.y) * e }
        n.g.setAttribute('transform', `translate(${n.cur.x.toFixed(1)} ${n.cur.y.toFixed(1)})`)
      }
    }
    for (const n of this.nodes.values()) {
      if (!n.conn || !n.parent) continue
      const p = this.nodes.get(n.parent)
      if (!p) continue
      if (n.link === 'down') {
        n.conn.setAttribute('d', connectorDown(this.midX(p), p.cur.y + this.halfH(p), this.midX(n), n.cur.y - this.halfH(n)))
        continue
      }
      if (n.link === 'straight') {
        const a = this.box(p), b = this.box(n)
        n.conn.setAttribute('d', `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`)
        continue
      }
      if (n.link === 'rake') {
        n.conn.setAttribute('d', rake(this.leftX(p) + 8, p.cur.y + this.halfH(p), n.cur.x, n.cur.y))
        continue
      }
      // A heading put above or below the title hangs from its edge there, not round from its side.
      if (n.kind === 'cat' && this.board?.pins?.[this.shape]?.[n.key] && Math.abs(n.cur.x - p.cur.x) < p.w / 2 && Math.abs(n.cur.y - p.cur.y) > ROOT_RY + CAT_H / 2) {
        const [up, low] = n.cur.y > p.cur.y ? [p, n] : [n, p]
        n.conn.setAttribute('d', connectorDown(up.cur.x, up.cur.y + this.halfH(up), low.cur.x, low.cur.y - this.halfH(low)))
        continue
      }
      // An item leaves its heading on the side it sits on, which a person may have changed.
      const side = n.kind === 'cat' || p.kind === 'cat' ? n.side : p.side
      const a = this.outPoint(p, side)
      const b = this.inPoint(n)
      n.conn.setAttribute('d', connector(a.x, a.y, b.x, b.y))
    }
    this.drawFlows()
    this.drawExtras()
    const k = this.queue.reduced ? 1 : Math.min(1, dt / 250)
    const v = this.view, tg = this.target
    if (Math.abs(v.x - tg.x) + Math.abs(v.y - tg.y) + Math.abs(v.w - tg.w) + Math.abs(v.h - tg.h) > 0.5) {
      v.x += (tg.x - v.x) * k; v.y += (tg.y - v.y) * k; v.w += (tg.w - v.w) * k; v.h += (tg.h - v.h) * k
      this.applyView()
    }
  }

  /**
   * Arrows (process) or a line (timeline) joining consecutive items. A new one draws in after
   * both its ends, like any connector; one that wraps to the next row curves down instead of
   * cutting back across the row.
   */
  private drawFlows(): void {
    const steps = this.sequence.map((id) => this.nodes.get(id)).filter((n): n is NodeView => !!n)
    const need = Math.max(0, steps.length - 1)
    while (this.flows.length < need) {
      const el = svg('path', { class: 'flow', pathLength: '1' })
      this.flowLayer.append(el)
      this.flows.push(el)
      if (this.queue.reduced) drawn(el)
      else {
        undrawn(el)
        this.queue.push(drawTask(() => el))
      }
    }
    while (this.flows.length > need) this.flows.pop()!.remove()
    for (let i = 0; i < need; i++) {
      const a = steps[i], b = steps[i + 1], el = this.flows[i]
      el.setAttribute('class', `flow ${this.seqKind}`)
      el.setAttribute('data-from', a.key)
      el.setAttribute('data-to', b.key)
      if (this.seqKind === 'arrow') el.setAttribute('marker-end', 'url(#rb-arrow)')
      else el.removeAttribute('marker-end')
      const sameRow = Math.abs(a.to.y - b.to.y) < 1
      if (sameRow) {
        // A tick sits just after its step; the arrow starts past it.
        el.setAttribute('d', connector(a.cur.x + a.w + (a.ticked ? 38 : 6), a.cur.y, b.cur.x - 6, b.cur.y))
      } else {
        const ax = a.cur.x + a.w / 2, ay = a.cur.y + ITEM_H / 2 + 4
        const bx = b.cur.x + b.w / 2, by = b.cur.y - ITEM_H / 2 - 6
        const mid = (ay + by) / 2
        if (lineMode() === 'circuit') el.setAttribute('d', traceDown(ax, ay, bx, by))
        else el.setAttribute('d', `M ${ax.toFixed(1)} ${ay.toFixed(1)} C ${ax.toFixed(1)} ${mid.toFixed(1)} ${bx.toFixed(1)} ${mid.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`)
      }
    }
  }

  /** Re-fit when the window changes size. */
  resize(): void {
    this.fitCamera()
  }
}
