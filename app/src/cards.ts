import type { Board, Card } from './types'
import type { CanvasRenderer } from './canvasRender'
import { freeRoom, type Room } from './arrange'
import { CANVAS_H, CANVAS_W, type Rect } from './geometry'

/** The sides a card can be resized from. */
export type CardEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const EDGES: CardEdge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const MIN_W = 240
const MIN_H = 160

/** A card with one edge or corner dragged by (dx, dy): the other side stays where it is. */
export function resizeCard(r: Rect, edge: CardEdge, dx: number, dy: number): Rect {
  const out = { x: r.x, y: r.y, w: r.w, h: r.h }
  if (edge.includes('e')) out.w = Math.max(MIN_W, r.w + dx)
  if (edge.includes('s')) out.h = Math.max(MIN_H, r.h + dy)
  if (edge.includes('w')) {
    out.w = Math.max(MIN_W, r.w - dx)
    out.x = r.x + r.w - out.w
  }
  if (edge.includes('n')) {
    out.h = Math.max(MIN_H, r.h - dy)
    out.y = r.y + r.h - out.h
  }
  return out
}

/** Never so far off the page that the title bar can't be caught again. */
export function keepInReach(r: Rect): Rect {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  return { ...r, x: clamp(r.x, 120 - r.w, CANVAS_W - 120), y: clamp(r.y, 0, CANVAS_H - 40) }
}

/** No network, no parent access: generated HTML can draw and animate, nothing else. */
export const CARD_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:"

export function sandboxed(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CARD_CSP}">`
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + meta)
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => `${m}<head>${meta}</head>`)
  return `<!doctype html><html><head>${meta}</head><body>${html}</body></html>`
}

interface CardView {
  id: string
  el: HTMLDivElement
  body: HTMLDivElement
  title: HTMLElement
  prompt: string
  status: Card['status']
  html: string
  /** The "drawing… 7 s" line, while it is being made. */
  clock?: HTMLElement
}

/** Cards float over the map and the canvas as HTML, positioned from canvas coordinates every frame. */
export class CardLayer {
  private views = new Map<string, CardView>()
  private board: Board | null = null
  /** edge null: the whole card is being moved. */
  private drag: { id: string; sx: number; sy: number; from: Rect; edge: CardEdge | null } | null = null
  onPlace: (id: string, x: number, y: number, w?: number, h?: number) => void = () => {}
  onClose: (id: string) => void = () => {}
  onRetry: (id: string) => void = () => {}

  constructor(private host: HTMLElement, private canvas: CanvasRenderer) {
    window.addEventListener('pointermove', (e) => this.move(e))
    window.addEventListener('pointerup', (e) => this.up(e))
    window.addEventListener('pointercancel', (e) => this.up(e, true))
  }

  set visible(v: boolean) {
    this.host.hidden = !v
  }

  render(board: Board): void {
    this.board = board
    const live = new Set<string>()
    for (const c of board.cards) {
      live.add(c.id)
      let v = this.views.get(c.id)
      if (!v) {
        v = this.create(c)
        this.views.set(c.id, v)
        this.fill(v, c)
      }
      if (v.prompt !== c.prompt) {
        // Another slide's card with the same id.
        v.prompt = v.title.textContent = c.prompt
      }
      if (v.status !== c.status || v.html !== c.html) this.fill(v, c)
    }
    for (const [id, v] of this.views) {
      if (!live.has(id)) {
        v.el.remove()
        this.views.delete(id)
      }
    }
    this.position()
  }

  private create(c: Card): CardView {
    const el = document.createElement('div')
    el.className = 'card'
    const bar = document.createElement('div')
    bar.className = 'card-bar'
    const title = document.createElement('span')
    title.textContent = c.prompt
    const close = document.createElement('button')
    close.textContent = '×'
    close.title = 'Remove card'
    close.addEventListener('pointerdown', (e) => e.stopPropagation())
    close.addEventListener('click', () => this.onClose(c.id))
    bar.append(title, close)
    bar.addEventListener('pointerdown', (e) => this.start(e, c.id, null))
    const body = document.createElement('div')
    body.className = 'card-body'
    const edges = EDGES.map((edge) => {
      const d = document.createElement('div')
      d.className = 'card-edge'
      d.dataset.edge = edge
      d.addEventListener('pointerdown', (e) => this.start(e, c.id, edge))
      return d
    })
    el.append(bar, body, ...edges)
    this.host.append(el)
    return { id: c.id, el, body, title, prompt: c.prompt, status: c.status, html: c.html }
  }

  private fill(v: CardView, c: Card): void {
    v.status = c.status
    v.html = c.html
    v.el.dataset.status = c.status
    v.clock = undefined
    if (c.status === 'ready') {
      const f = document.createElement('iframe')
      f.setAttribute('sandbox', 'allow-scripts')
      f.setAttribute('referrerpolicy', 'no-referrer')
      f.title = c.prompt
      f.srcdoc = sandboxed(c.html)
      v.body.replaceChildren(f)
    } else if (c.status === 'failed') {
      const p = document.createElement('p')
      p.className = 'card-msg'
      p.textContent = `Couldn't make this card: ${c.error ?? 'unknown error'}`
      const retry = document.createElement('button')
      retry.textContent = 'Try again'
      retry.addEventListener('click', () => this.onRetry(c.id))
      v.body.replaceChildren(p, retry)
    } else {
      const p = document.createElement('p')
      p.className = 'card-msg drawing'
      v.clock = p
      v.body.replaceChildren(p)
      this.tickClock(v, c)
    }
  }

  /** Called every frame and on resize: follow the canvas's scale and offset. */
  position(): void {
    if (!this.board || this.host.hidden) return
    for (const c of this.board.cards) {
      const v = this.views.get(c.id)
      if (!v) continue
      this.tickClock(v, c)
      if (this.drag?.id !== c.id) this.put(v, c)
    }
  }

  private put(v: CardView, c: Rect): void {
    const hostBox = this.host.getBoundingClientRect()
    const s = this.canvas.toScreen(c)
    v.el.style.transform = `translate(${(s.left - hostBox.left).toFixed(1)}px, ${(s.top - hostBox.top).toFixed(1)}px) scale(${s.scale.toFixed(4)})`
    v.el.style.width = `${c.w}px`
    v.el.style.height = `${c.h}px`
    // The edges stay as easy to catch however small the card is shown.
    v.el.style.setProperty('--grab', `${(12 / (s.scale || 1)).toFixed(1)}px`)
  }

  /** The space the cards leave, as fractions of the view (for the map to fit itself into). */
  room(): Room {
    const box = this.host.parentElement?.getBoundingClientRect()
    if (!this.board || !box?.width || !box.height) return freeRoom([])
    return freeRoom(
      this.board.cards.map((c) => {
        const s = this.canvas.toScreen(c)
        return { x: (s.left - box.left) / box.width, y: (s.top - box.top) / box.height, w: (c.w * s.scale) / box.width, h: (c.h * s.scale) / box.height }
      }),
    )
  }

  /** How long a card has been in the making; most take about 20 seconds. */
  private tickClock(v: CardView, c: Card): void {
    if (c.status !== 'generating' || !v.clock) return
    const secs = Math.max(0, Math.round((Date.now() - (c.startedAt ?? Date.now())) / 1000))
    const text = `drawing… ${secs} s`
    if (v.clock.textContent !== text) v.clock.textContent = text
  }

  private start(e: PointerEvent, id: string, edge: CardEdge | null): void {
    const c = this.board?.cards.find((x) => x.id === id)
    if (!c || e.button !== 0) return
    e.preventDefault()
    this.drag = { id, sx: e.clientX, sy: e.clientY, from: { x: c.x, y: c.y, w: c.w, h: c.h }, edge }
    this.views.get(id)?.el.classList.add('dragging')
    // The cards' own pages would swallow the pointer as it passes over them.
    this.host.classList.add('dragging')
  }

  /** Where the dragged card is with the pointer here. */
  private dragged(e: PointerEvent): Rect {
    const d = this.drag!
    const scale = this.canvas.toScreen({ x: 0, y: 0, w: 1, h: 1 }).scale || 1
    const dx = (e.clientX - d.sx) / scale, dy = (e.clientY - d.sy) / scale
    return d.edge ? resizeCard(d.from, d.edge, dx, dy) : keepInReach({ ...d.from, x: d.from.x + dx, y: d.from.y + dy })
  }

  private move(e: PointerEvent): void {
    const v = this.drag && this.views.get(this.drag.id)
    if (v) this.put(v, this.dragged(e))
  }

  private up(e: PointerEvent, cancelled = false): void {
    const d = this.drag
    if (!d) return
    const r = this.dragged(e)
    this.drag = null
    this.views.get(d.id)?.el.classList.remove('dragging')
    this.host.classList.remove('dragging')
    if (cancelled || Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) < 3) return this.position()
    this.onPlace(d.id, r.x, r.y, r.w, r.h)
  }
}
