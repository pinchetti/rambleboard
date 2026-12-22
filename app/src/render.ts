import type { Board } from './types'
import { AnimQueue, TICK_MS, type Task } from './anim'
import { drawn, drawTask, svg, undrawn, writeTask, markLink } from './hand'
import { mindmapLayout, type Pos } from './layout'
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
  link?: 'down' | 'rake'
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
  private nodeLayer: SVGGElement
  private measureEl: SVGTextElement
  private view = { x: -600, y: -320, w: 1200, h: 640 }
  private target = { ...this.view }
  private selected: string | null = null
  /** Words shown as icons (slice 13). Only how the board is shown: the board keeps its words. */
  private icons = false
  onSelect: (key: string | null) => void = () => {}

  constructor(private root: SVGSVGElement) {
    this.connLayer = svg('g', { class: 'conns' })
    this.flowLayer = svg('g', { class: 'flows' })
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
    root.append(this.connLayer, this.flowLayer, this.nodeLayer, this.measureEl)
    root.addEventListener('pointerdown', (e) => {
      if (e.target === root) this.onSelect(null)
    })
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
    this.selected = null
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
    const tree = (TEMPLATES[board.template] ?? TEMPLATES.mindmap).shape === 'tree'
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

    const pos = this.layout(board)
    const now = performance.now()
    for (const n of this.nodes.values()) {
      const p = pos.get(n.key)
      n.g.classList.toggle('unplaced', !p)
      if (p) this.setTarget(n, p, now, pos.get('root'))
    }
    this.fitCamera()
  }

  /** Positions for the board's template. Nodes left out (e.g. headers in a process) are hidden. */
  private layout(board: Board): Map<string, Pos> {
    const t = TEMPLATES[board.template] ?? TEMPLATES.mindmap
    this.root.classList.toggle('flat', t.shape !== 'radial' && t.shape !== 'tree')
    this.sequence = []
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
    const isNew = n.t0 === 0
    // A bubble's tail points back to the title.
    const tail = n.bubble ? { x: (p.x < title.x ? -1 : 1) as 1 | -1, up: p.y > title.y + 4 } : undefined
    n.link = p.link
    if (n.side !== p.side || n.tail?.x !== tail?.x || n.tail?.up !== tail?.up) {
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
    let w = Math.max(1100, x1 - x0 + pad * 2)
    let h = Math.max(600, y1 - y0 + pad * 2)
    const rect = this.root.getBoundingClientRect()
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 16 / 9
    if (w / h > aspect) h = w / aspect
    else w = h * aspect
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    this.target = { x: cx - w / 2, y: cy - h / 2, w, h }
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
      if (n.link === 'rake') {
        n.conn.setAttribute('d', rake(this.leftX(p) + 8, p.cur.y + this.halfH(p), n.cur.x, n.cur.y))
        continue
      }
      const side = n.kind === 'cat' ? n.side : p.side
      const a = this.outPoint(p, side)
      const b = this.inPoint(n)
      n.conn.setAttribute('d', connector(a.x, a.y, b.x, b.y))
    }
    this.drawFlows()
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
        el.setAttribute('d', connector(a.cur.x + a.w + 6, a.cur.y, b.cur.x - 6, b.cur.y))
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
