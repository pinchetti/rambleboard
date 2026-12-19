import type { Board } from './types'
import { AnimQueue, DRAW_MS, TICK_MS, charsAt, revealSchedule, writeDuration, type Task } from './anim'
import { mindmapLayout, type Pos } from './layout'
import { connector, roughEllipse, roughRect, seedOf, tickPath } from './rough'

const NS = 'http://www.w3.org/2000/svg'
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

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  return el
}

/** A path not drawn yet. Hidden rather than a zero dash, which round caps would show as a dot. */
function undrawn(el: SVGPathElement): void {
  el.style.visibility = 'hidden'
  el.style.strokeDasharray = '0 1'
}
function drawn(el: SVGPathElement): void {
  el.style.visibility = 'visible'
  el.style.strokeDasharray = ''
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** Draws the board as an animated mind map. Diffs each new board against what's on screen. */
export class MindMapRenderer {
  readonly queue = new AnimQueue()
  private nodes = new Map<string, NodeView>()
  private connLayer: SVGGElement
  private nodeLayer: SVGGElement
  private measureEl: SVGTextElement
  private view = { x: -600, y: -320, w: 1200, h: 640 }
  private target = { ...this.view }
  private selected: string | null = null
  onSelect: (key: string | null) => void = () => {}

  constructor(private root: SVGSVGElement) {
    this.connLayer = svg('g', { class: 'conns' })
    this.nodeLayer = svg('g', { class: 'nodes' })
    this.measureEl = svg('text', { class: 'measure', x: '-9999', y: '-9999' })
    root.append(this.connLayer, this.nodeLayer, this.measureEl)
    root.addEventListener('pointerdown', (e) => {
      if (e.target === root) this.onSelect(null)
    })
    this.applyView()
  }

  set reduced(v: boolean) {
    this.queue.reduced = v
    this.root.classList.toggle('reduced', v)
  }

  private measure(text: string, kind: Kind): number {
    this.measureEl.setAttribute('class', `measure label ${kind}`)
    this.measureEl.textContent = text
    return this.measureEl.getComputedTextLength()
  }

  // ── geometry ─────────────────────────────────────────────────────────

  private size(n: NodeView, label: string): void {
    const t = this.measure(label, n.kind)
    n.w = n.kind === 'item' ? t + ITEM_PAD * 2 : n.kind === 'cat' ? t + CAT_PAD * 2 : t + ROOT_PAD * 2
  }

  private geometry(n: NodeView): void {
    const seed = seedOf(n.key + n.label)
    if (n.kind === 'root') {
      n.shape.setAttribute('d', roughEllipse(0, 0, n.w / 2, ROOT_RY, seed))
      n.text.setAttribute('x', '0')
      n.text.setAttribute('y', '8')
      n.text.setAttribute('text-anchor', 'middle')
    } else if (n.kind === 'cat') {
      n.shape.setAttribute('d', roughRect(-n.w / 2, -CAT_H / 2, n.w, CAT_H, seed))
      n.text.setAttribute('x', '0')
      n.text.setAttribute('y', '7')
      n.text.setAttribute('text-anchor', 'middle')
    } else {
      const x0 = n.side === 1 ? 0 : -n.w
      n.shape.setAttribute('d', roughRect(x0, -ITEM_H / 2, n.w, ITEM_H, seed))
      n.text.setAttribute('x', String(x0 + ITEM_PAD))
      n.text.setAttribute('y', '6')
      n.text.setAttribute('text-anchor', 'start')
      n.tick?.setAttribute('d', tickPath(n.side === 1 ? n.w + 20 : -n.w - 20, 0))
    }
  }

  /** Where this node's incoming line ends, and where outgoing lines start. */
  private inPoint(n: NodeView): XY {
    if (n.kind === 'cat') return { x: n.cur.x - n.side * (n.w / 2), y: n.cur.y }
    return { x: n.cur.x, y: n.cur.y }
  }
  private outPoint(n: NodeView, side: 1 | -1): XY {
    if (n.kind === 'root') return { x: n.cur.x + side * (n.w / 2), y: n.cur.y }
    return { x: n.cur.x + side * (n.w / 2), y: n.cur.y }
  }

  // ── node lifecycle ───────────────────────────────────────────────────

  private create(key: string, kind: Kind, label: string, parent: string | null): NodeView {
    const g = svg('g', { class: `node ${kind}` })
    const shape = svg('path', { class: 'shape', pathLength: '1' })
    const text = svg('text', { class: `label ${kind}` })
    g.append(shape, text)
    g.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      this.onSelect(key)
    })
    this.nodeLayer.append(g)
    let conn: SVGPathElement | undefined
    if (parent) {
      conn = svg('path', { class: `conn ${kind}`, pathLength: '1' })
      this.connLayer.append(conn)
    }
    const n: NodeView = {
      key, kind, g, shape, text, conn, parent, label, ticked: false, w: 0, side: 1,
      cur: { x: 0, y: 0 }, from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, t0: 0,
    }
    this.size(n, label)
    this.geometry(n)
    this.nodes.set(key, n)
    return n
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
    const sched = revealSchedule(label)
    const dur = writeDuration(label)
    return {
      duration: dur,
      begin: () => {
        n.g.style.opacity = '1'
        if (rewrite) {
          n.label = label
          this.size(n, label)
          this.geometry(n)
          undrawn(n.shape)
        }
        n.text.textContent = ''
      },
      update: (p) => {
        n.text.textContent = label.slice(0, charsAt(sched, p * dur))
      },
    }
  }

  private drawTask(get: () => SVGPathElement | undefined, duration: number, end?: () => void): Task {
    return {
      duration,
      begin: () => {
        const el = get()
        if (el) undrawn(el)
      },
      update: (p) => {
        const el = get()
        if (!el) return
        if (p >= 1) drawn(el)
        else if (p > 0) {
          el.style.visibility = 'visible'
          el.style.strokeDasharray = `${p} 1`
        }
      },
      end,
    }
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
    const tasks: Task[] = [this.writeTask(n, n.label, false), this.drawTask(() => n.shape, DRAW_MS)]
    if (n.conn) tasks.push(this.drawTask(() => n.conn, DRAW_MS, () => n.kind === 'item' && this.fresh(n)))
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
    this.queue.push(this.drawTask(() => el, TICK_MS, clearAuto))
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
      } else this.queue.push(this.writeTask(root, board.title, true), this.drawTask(() => root.shape, DRAW_MS))
    }

    for (const c of board.categories) {
      const key = `cat:${c.key}`
      live.add(key)
      if (!this.nodes.has(key)) this.enter(this.create(key, 'cat', c.name, 'root'), instant)
    }

    for (const it of board.items) {
      live.add(it.id)
      const parent = `cat:${it.category}`
      let n = this.nodes.get(it.id)
      if (!n) {
        n = this.create(it.id, 'item', it.text, parent)
        this.enter(n, instant)
      } else {
        n.parent = parent
        if (n.label !== it.text) {
          if (instant) {
            n.label = it.text
            this.size(n, n.label)
            this.geometry(n)
            this.showAll(n)
          } else {
            this.queue.push(this.writeTask(n, it.text, true), this.drawTask(() => n!.shape, DRAW_MS))
          }
        }
      }
      if (n.ticked !== it.ticked) this.setTick(n, it.ticked, it.tickedBy === 'model', instant)
    }

    for (const n of [...this.nodes.values()]) if (!live.has(n.key)) this.leave(n)
    if (this.selected && !this.nodes.has(this.selected)) this.select(null)

    const pos = mindmapLayout(
      board.categories.map((c) => ({ key: c.key, items: board.items.filter((i) => i.category === c.key).map((i) => i.id) })),
    )
    const now = performance.now()
    for (const n of this.nodes.values()) {
      const p = pos.get(n.key)
      if (p) this.setTarget(n, p, now)
    }
    this.fitCamera()
  }

  private setTarget(n: NodeView, p: Pos, now: number): void {
    const isNew = n.t0 === 0
    if (n.side !== p.side) {
      n.side = p.side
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
      const side = n.kind === 'cat' ? n.side : p.side
      const a = this.outPoint(p, side)
      const b = this.inPoint(n)
      n.conn.setAttribute('d', connector(a.x, a.y, b.x, b.y))
    }
    const k = this.queue.reduced ? 1 : Math.min(1, dt / 250)
    const v = this.view, tg = this.target
    if (Math.abs(v.x - tg.x) + Math.abs(v.y - tg.y) + Math.abs(v.w - tg.w) + Math.abs(v.h - tg.h) > 0.5) {
      v.x += (tg.x - v.x) * k; v.y += (tg.y - v.y) * k; v.w += (tg.w - v.w) * k; v.h += (tg.h - v.h) * k
      this.applyView()
    }
  }

  /** Re-fit when the window changes size. */
  resize(): void {
    this.fitCamera()
  }
}
