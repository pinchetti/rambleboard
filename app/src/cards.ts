import type { Board, Card } from './types'
import type { CanvasRenderer } from './canvasRender'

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
  status: Card['status']
  html: string
}

/** Cards float over the canvas as HTML, positioned from canvas coordinates every frame. */
export class CardLayer {
  private views = new Map<string, CardView>()
  private board: Board | null = null
  private drag: { id: string; sx: number; sy: number; ox: number; oy: number; resize: boolean; ow: number; oh: number } | null = null
  onPlace: (id: string, x: number, y: number, w?: number, h?: number) => void = () => {}
  onClose: (id: string) => void = () => {}
  onRetry: (id: string) => void = () => {}

  constructor(private host: HTMLElement, private canvas: CanvasRenderer) {
    window.addEventListener('pointermove', (e) => this.move(e))
    window.addEventListener('pointerup', (e) => this.up(e))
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
    bar.addEventListener('pointerdown', (e) => this.start(e, c.id, false))
    const body = document.createElement('div')
    body.className = 'card-body'
    const grip = document.createElement('div')
    grip.className = 'card-grip'
    grip.addEventListener('pointerdown', (e) => this.start(e, c.id, true))
    el.append(bar, body, grip)
    this.host.append(el)
    return { id: c.id, el, body, status: 'generating', html: '' }
  }

  private fill(v: CardView, c: Card): void {
    v.status = c.status
    v.html = c.html
    v.el.dataset.status = c.status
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
      p.textContent = 'drawing…'
      v.body.replaceChildren(p)
    }
  }

  /** Called every frame and on resize: follow the canvas's scale and offset. */
  position(): void {
    if (!this.board || this.host.hidden) return
    const hostBox = this.host.getBoundingClientRect()
    for (const c of this.board.cards) {
      const v = this.views.get(c.id)
      if (!v || this.drag?.id === c.id) continue
      const s = this.canvas.toScreen(c)
      v.el.style.transform = `translate(${(s.left - hostBox.left).toFixed(1)}px, ${(s.top - hostBox.top).toFixed(1)}px) scale(${s.scale.toFixed(4)})`
      v.el.style.width = `${c.w}px`
      v.el.style.height = `${c.h}px`
    }
  }

  private start(e: PointerEvent, id: string, resize: boolean): void {
    const c = this.board?.cards.find((x) => x.id === id)
    if (!c) return
    e.preventDefault()
    this.drag = { id, sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y, ow: c.w, oh: c.h, resize }
    this.views.get(id)?.el.classList.add('dragging')
  }

  private move(e: PointerEvent): void {
    const d = this.drag
    if (!d) return
    const v = this.views.get(d.id)
    const scale = this.canvas.toScreen({ x: 0, y: 0, w: 1, h: 1 }).scale || 1
    const dx = (e.clientX - d.sx) / scale, dy = (e.clientY - d.sy) / scale
    if (!v) return
    const hostBox = this.host.getBoundingClientRect()
    if (d.resize) {
      v.el.style.width = `${Math.max(240, d.ow + dx)}px`
      v.el.style.height = `${Math.max(160, d.oh + dy)}px`
    } else {
      const s = this.canvas.toScreen({ x: d.ox + dx, y: d.oy + dy, w: 1, h: 1 })
      v.el.style.transform = `translate(${(s.left - hostBox.left).toFixed(1)}px, ${(s.top - hostBox.top).toFixed(1)}px) scale(${s.scale.toFixed(4)})`
    }
  }

  private up(e: PointerEvent): void {
    const d = this.drag
    if (!d) return
    this.drag = null
    this.views.get(d.id)?.el.classList.remove('dragging')
    const scale = this.canvas.toScreen({ x: 0, y: 0, w: 1, h: 1 }).scale || 1
    const dx = (e.clientX - d.sx) / scale, dy = (e.clientY - d.sy) / scale
    if (Math.abs(dx) + Math.abs(dy) < 3) return this.position()
    if (d.resize) this.onPlace(d.id, d.ox, d.oy, Math.max(240, d.ow + dx), Math.max(160, d.oh + dy))
    else this.onPlace(d.id, d.ox + dx, d.oy + dy)
  }
}
