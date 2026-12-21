import type { Board, Link, Shape } from './types'
import { shapeAt } from './pen'
import { AnimQueue, type Task } from './anim'
import { drawn, drawTask, fadeTask, svg, undrawn, writeTask, markLink } from './hand'
import { CANVAS_H, CANVAS_W, centre, type Rect } from './geometry'
import { ICON_SVG } from './icons'
import { lineMode, roughEllipse, roughRect, seedOf, trace, traceDown } from './rough'
import { iconize } from './iconWords'
import type { Pt } from './recognize'

const ICON_SIZE = 34
const ICON_MS = 300

interface ShapeView {
  id: string
  g: SVGGElement
  outline: SVGPathElement
  text: SVGTextElement
  icon: SVGGElement
  label: string
  iconName?: string
  key: string // geometry fingerprint
}

interface LinkView {
  id: string
  g: SVGGElement
  line: SVGPathElement
  head: SVGPathElement
  text: SVGTextElement
  label: string
  frac: number
}

/** Where the line between two shape centres leaves shape r. */
function edgePoint(r: Shape, toward: { x: number; y: number }): { x: number; y: number } {
  const c = centre(r)
  const dx = toward.x - c.x, dy = toward.y - c.y
  if (!dx && !dy) return c
  if (r.kind === 'circle') {
    const a = Math.atan2(dy, dx)
    return { x: c.x + Math.cos(a) * (r.w / 2 + 4), y: c.y + Math.sin(a) * (r.h / 2 + 4) }
  }
  const sx = dx ? (r.w / 2 + 4) / Math.abs(dx) : Infinity
  const sy = dy ? (r.h / 2 + 4) / Math.abs(dy) : Infinity
  const s = Math.min(sx, sy)
  return { x: c.x + dx * s, y: c.y + dy * s }
}

/** The drawing canvas: shapes, labels with icons, arrows. Fixed 1600 x 900 world so nothing moves while you draw. */
export class CanvasRenderer {
  readonly queue = new AnimQueue()
  private shapes = new Map<string, ShapeView>()
  private links = new Map<string, LinkView>()
  private linkLayer: SVGGElement
  private shapeLayer: SVGGElement
  private penLayer: SVGGElement
  private measureEl: SVGTextElement
  private board: Board | null = null
  private selected: string | null = null
  private pen: { pts: Pt[]; path: SVGPathElement; id: number } | null = null
  /** Words shown as icons (slice 13); the board keeps its words. */
  private icons = false

  setIcons(on: boolean): void {
    this.icons = on
  }

  private shown(s: Shape): string {
    return this.icons ? iconize(s.label) : s.label
  }
  private drag: { id: string; dx: number; dy: number; moved: boolean; start: Pt } | null = null

  onStroke: (pts: Pt[], at: number) => void = () => {}
  onSelect: (id: string | null) => void = () => {}
  onPlace: (id: string, x: number, y: number) => void = () => {}

  constructor(readonly root: SVGSVGElement) {
    root.setAttribute('viewBox', `0 0 ${CANVAS_W} ${CANVAS_H}`)
    root.setAttribute('preserveAspectRatio', 'xMidYMid meet')
    const bg = svg('rect', { class: 'canvas-bg', x: '0', y: '0', width: String(CANVAS_W), height: String(CANVAS_H), rx: '18' })
    const defs = svg('defs')
    this.linkLayer = svg('g', { class: 'links' })
    this.shapeLayer = svg('g', { class: 'shapes' })
    this.penLayer = svg('g', { class: 'pen' })
    this.measureEl = svg('text', { class: 'measure label', x: '-9999', y: '-9999' })
    this.measureEl.style.fontSize = '24px'
    root.append(defs, bg, this.linkLayer, this.shapeLayer, this.penLayer, this.measureEl)

    root.addEventListener('pointerdown', (e) => this.down(e))
    root.addEventListener('pointermove', (e) => this.move(e))
    root.addEventListener('pointerup', (e) => this.up(e))
    root.addEventListener('pointercancel', () => this.cancel())
  }

  set reduced(v: boolean) {
    this.queue.reduced = v
  }

  // ── pointer ──────────────────────────────────────────────────────────

  toWorld(e: { clientX: number; clientY: number }): Pt {
    const m = this.root.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }

  /** Canvas units to screen pixels, for the card overlay. */
  toScreen(r: Rect): { left: number; top: number; scale: number } {
    const m = this.root.getScreenCTM()
    if (!m) return { left: 0, top: 0, scale: 1 }
    const p = new DOMPoint(r.x, r.y).matrixTransform(m)
    return { left: p.x, top: p.y, scale: m.a }
  }

  private shapeAt(p: Pt): Shape | undefined {
    return this.board ? shapeAt(this.board, p) : undefined
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0) return
    const p = this.toWorld(e)
    const hit = this.shapeAt(p)
    try {
      this.root.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic or already-released pointer */
    }
    // Alt or a press inside a shape's label area drags it; otherwise the pen draws (even over shapes,
    // so you can draw arrows from one to another).
    if (hit && (e.altKey || this.selected === hit.id)) {
      this.drag = { id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y, moved: false, start: p }
      return
    }
    const path = svg('path', { class: 'ink' })
    this.penLayer.append(path)
    this.pen = { pts: [p], path, id: e.pointerId }
  }

  private move(e: PointerEvent): void {
    if (this.drag) {
      const p = this.toWorld(e)
      if (Math.hypot(p.x - this.drag.start.x, p.y - this.drag.start.y) > 4) this.drag.moved = true
      const v = this.shapes.get(this.drag.id)
      if (v && this.drag.moved) v.g.setAttribute('transform', `translate(${(p.x - this.drag.dx).toFixed(1)} ${(p.y - this.drag.dy).toFixed(1)})`)
      return
    }
    if (!this.pen) return
    const p = this.toWorld(e)
    const last = this.pen.pts[this.pen.pts.length - 1]
    if (Math.hypot(p.x - last.x, p.y - last.y) < 2) return
    this.pen.pts.push(p)
    this.pen.path.setAttribute('d', this.pen.pts.map((q, i) => `${i ? 'L' : 'M'} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(' '))
  }

  private up(e: PointerEvent): void {
    if (this.drag) {
      const d = this.drag
      this.drag = null
      if (d.moved) {
        const p = this.toWorld(e)
        this.onPlace(d.id, p.x - d.dx, p.y - d.dy)
      } else this.onSelect(d.id)
      return
    }
    if (!this.pen) return
    const { pts, path } = this.pen
    this.pen = null
    // Keep the raw ink on screen briefly so the tidy shape replaces it without a gap.
    window.setTimeout(() => path.remove(), 250)
    if (pts.length < 3 || Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) + pts.length < 6) {
      const hit = this.shapeAt(pts[0])
      this.onSelect(hit ? hit.id : null)
      return
    }
    this.onStroke(pts, performance.now())
  }

  private cancel(): void {
    this.pen?.path.remove()
    this.pen = null
    this.drag = null
  }

  /** Forget everything on screen at once: another slide's board is about to be drawn. */
  clear(): void {
    this.queue.flush()
    for (const v of this.shapes.values()) v.g.remove()
    this.shapes.clear()
    for (const v of this.links.values()) v.g.remove()
    this.links.clear()
    this.selected = null
    this.drag = null
  }

  select(id: string | null): void {
    if (this.selected) this.shapes.get(this.selected)?.g.classList.remove('selected')
    this.selected = id
    if (id) this.shapes.get(id)?.g.classList.add('selected')
  }

  // ── reconcile ────────────────────────────────────────────────────────

  private measure(text: string): number {
    this.measureEl.textContent = text
    return this.measureEl.getComputedTextLength()
  }

  private outlinePath(s: Shape): string {
    const seed = seedOf(s.id)
    if (s.kind === 'circle') return roughEllipse(s.w / 2, s.h / 2, s.w / 2, s.h / 2, seed)
    if (s.kind === 'freeform') return s.path ?? ''
    return roughRect(0, 0, s.w, s.h, seed)
  }

  /** Place label and icon inside the shape; shrink text that doesn't fit. */
  private layoutLabel(v: ShapeView, s: Shape): void {
    const hasIcon = !!s.icon && !!ICON_SVG[s.icon]
    const tw = this.measure(this.shown(s) || ' ')
    const room = s.w - 28 - (hasIcon ? ICON_SIZE + 8 : 0)
    const scale = tw > room && tw > 0 ? Math.max(0.55, room / tw) : 1
    v.text.style.fontSize = `${(24 * scale).toFixed(1)}px`
    const total = (hasIcon ? ICON_SIZE + 8 : 0) + Math.min(tw * scale, room)
    const x0 = s.w / 2 - total / 2
    const cy = s.kind === 'freeform' ? s.h + 26 : s.h / 2
    v.icon.setAttribute('transform', `translate(${x0.toFixed(1)} ${(cy - ICON_SIZE / 2).toFixed(1)}) scale(${ICON_SIZE / 24})`)
    v.text.setAttribute('x', (x0 + (hasIcon ? ICON_SIZE + 8 : 0)).toFixed(1))
    v.text.setAttribute('y', (cy + 8).toFixed(1))
    v.icon.innerHTML = hasIcon ? ICON_SVG[s.icon!] : ''
  }

  private writeTasks(v: ShapeView, s: Shape): Task[] {
    const label = this.shown(s)
    const tasks: Task[] = []
    if (label) {
      tasks.push(
        writeTask(v.text, label, () => {
          v.g.style.opacity = '1'
          v.icon.style.opacity = '0'
          this.layoutLabel(v, s)
        }),
      )
    }
    return tasks
  }

  private iconTask(v: ShapeView): Task {
    return fadeTask(v.icon, ICON_MS)
  }

  private outlineTask(v: ShapeView): Task {
    return drawTask(() => v.outline, { begin: () => (v.g.style.opacity = '1') })
  }

  private createShape(s: Shape, instant: boolean): ShapeView {
    const g = svg('g', { class: `shape ${s.kind}${s.createdBy === 'model' ? ' node' : ''}`, 'data-key': s.id })
    const outline = svg('path', { class: 'outline', pathLength: '1' })
    const icon = svg('g', { class: 'icon' })
    const text = svg('text', { class: 'label node' })
    g.append(outline, icon, text)
    this.shapeLayer.append(g)
    const v: ShapeView = { id: s.id, g, outline, text, icon, label: this.shown(s), iconName: s.icon, key: '' }
    this.geometry(v, s)
    if (instant) {
      text.textContent = v.label
      drawn(outline)
      return v
    }
    if (s.createdBy === 'person') {
      // The person just drew it: show the tidy outline now; the label writes in when it comes.
      drawn(outline)
      if (s.label) this.queue.push(...this.writeTasks(v, s), this.iconTask(v))
      return v
    }
    // A node from the model: the word first, then the box around it, then the icon.
    g.style.opacity = '0'
    undrawn(outline)
    this.queue.push(...this.writeTasks(v, s), this.outlineTask(v), this.iconTask(v))
    return v
  }

  private geometry(v: ShapeView, s: Shape): void {
    const key = `${s.x},${s.y},${s.w},${s.h},${s.kind},${s.icon ?? ''}`
    if (key === v.key) return
    v.key = key
    v.g.setAttribute('transform', `translate(${s.x} ${s.y})`)
    v.outline.setAttribute('d', this.outlinePath(s))
    this.layoutLabel(v, s)
  }

  private linkPath(l: Link): { d: string; head: string; mid: { x: number; y: number }; angle: number } | null {
    const a = this.board?.shapes.find((s) => s.id === l.from)
    const b = this.board?.shapes.find((s) => s.id === l.to)
    if (!a || !b) return null
    if (lineMode() === 'circuit') return this.tracePath(a, b)
    const p = edgePoint(a, centre(b))
    const q = edgePoint(b, centre(a))
    const ang = Math.atan2(q.y - p.y, q.x - p.x)
    const h = 14
    const head = `M ${(q.x - Math.cos(ang - 0.45) * h).toFixed(1)} ${(q.y - Math.sin(ang - 0.45) * h).toFixed(1)} L ${q.x.toFixed(1)} ${q.y.toFixed(1)} L ${(q.x - Math.cos(ang + 0.45) * h).toFixed(1)} ${(q.y - Math.sin(ang + 0.45) * h).toFixed(1)}`
    // A gentle bow so parallel arrows don't overlap.
    const mx = (p.x + q.x) / 2 - Math.sin(ang) * 12, my = (p.y + q.y) / 2 + Math.cos(ang) * 12
    return { d: `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`, head, mid: { x: mx, y: my }, angle: ang }
  }

  /**
   * The circuit look's arrow: from the middle of the facing sides, straight runs and 90° turns,
   * the head pointing along the last run.
   */
  private tracePath(a: Shape, b: Shape): { d: string; head: string; mid: { x: number; y: number }; angle: number } {
    const ca = centre(a), cb = centre(b)
    const across = Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)
    const sx = Math.sign(cb.x - ca.x) || 1, sy = Math.sign(cb.y - ca.y) || 1
    const p = across ? { x: ca.x + sx * (a.w / 2 + 4), y: ca.y } : { x: ca.x, y: ca.y + sy * (a.h / 2 + 4) }
    const q = across ? { x: cb.x - sx * (b.w / 2 + 4), y: cb.y } : { x: cb.x, y: cb.y - sy * (b.h / 2 + 4) }
    const ang = across ? (sx > 0 ? 0 : Math.PI) : sy > 0 ? Math.PI / 2 : -Math.PI / 2
    const h = 14
    const head = `M ${(q.x - Math.cos(ang - 0.45) * h).toFixed(1)} ${(q.y - Math.sin(ang - 0.45) * h).toFixed(1)} L ${q.x.toFixed(1)} ${q.y.toFixed(1)} L ${(q.x - Math.cos(ang + 0.45) * h).toFixed(1)} ${(q.y - Math.sin(ang + 0.45) * h).toFixed(1)}`
    // The label sits beside the middle run, which crosses the route's direction.
    const d = across ? trace(p.x, p.y, q.x, q.y, (p.x + q.x) / 2) : traceDown(p.x, p.y, q.x, q.y)
    return { d, head, mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, angle: across ? Math.PI / 2 : 0 }
  }

  private createLink(l: Link, instant: boolean): LinkView {
    const g = svg('g', { class: 'link', 'data-from': l.from, 'data-to': l.to })
    const line = svg('path', { class: 'arrow', pathLength: '1' })
    const head = svg('path', { class: 'arrowhead' })
    const text = svg('text', { class: 'label link-label', 'text-anchor': 'middle' })
    g.append(line, head, text)
    this.linkLayer.append(g)
    const v: LinkView = { id: l.id, g, line, head, text, label: l.label, frac: instant ? 1 : 0 }
    if (instant) {
      text.textContent = l.label
      return v
    }
    undrawn(line)
    head.style.opacity = '0'
    this.queue.push(
      drawTask(() => line, {
        progress: (p) => {
          v.frac = p
          if (p >= 1) head.style.opacity = '1'
        },
      }),
    )
    if (l.label) this.queue.push(writeTask(text, l.label))
    return v
  }

  render(board: Board, instant = false): void {
    this.board = board
    const live = new Set<string>()
    for (const s of board.shapes) {
      live.add(s.id)
      let v = this.shapes.get(s.id)
      if (!v) {
        v = this.createShape(s, instant)
        this.shapes.set(s.id, v)
        markLink(v.g, s.link)
        continue
      }
      markLink(v.g, s.link)
      this.geometry(v, s)
      const label = this.shown(s)
      if (v.label !== label || v.iconName !== s.icon) {
        const view = v
        if (instant) {
          this.layoutLabel(view, s)
          view.text.textContent = label
          view.icon.style.opacity = '1'
        } else this.queue.push(...this.writeTasks(view, s), this.iconTask(view))
      }
      v.label = label
      v.iconName = s.icon
    }
    for (const [id, v] of this.shapes) {
      if (!live.has(id)) {
        v.g.classList.add('leaving')
        window.setTimeout(() => v.g.remove(), 320)
        this.shapes.delete(id)
      }
    }
    const liveLinks = new Set<string>()
    for (const l of board.links) {
      liveLinks.add(l.id)
      let v = this.links.get(l.id)
      if (!v) {
        v = this.createLink(l, instant)
        this.links.set(l.id, v)
      } else if (v.label !== l.label) {
        v.label = l.label
        v.text.textContent = l.label
      }
    }
    for (const [id, v] of this.links) {
      if (!liveLinks.has(id)) {
        v.g.remove()
        this.links.delete(id)
      }
    }
    if (this.selected && !this.shapes.has(this.selected)) this.select(null)
    this.updateLinks()
  }

  private updateLinks(): void {
    if (!this.board) return
    for (const l of this.board.links) {
      const v = this.links.get(l.id)
      const geo = this.linkPath(l)
      if (!v || !geo) continue
      v.line.setAttribute('d', geo.d)
      v.head.setAttribute('d', geo.head)
      // Sit the label beside the line, on the outside of its bow.
      const off = 18
      const nx = -Math.sin(geo.angle) * off, ny = Math.cos(geo.angle) * off
      v.text.setAttribute('x', (geo.mid.x + nx).toFixed(1))
      v.text.setAttribute('y', (geo.mid.y + ny + 5).toFixed(1))
      v.text.setAttribute('text-anchor', Math.abs(Math.cos(geo.angle)) > 0.5 ? 'middle' : nx > 0 ? 'start' : 'end')
    }
  }

  frame(dt: number): void {
    this.queue.step(dt)
  }
}
