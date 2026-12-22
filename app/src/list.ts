import type { Board, Item, Op } from './types'
import { alsoIn, itemsInOrder, shownText } from './board'

/** The same items as the mind map, as a grouped checklist. */
export class ListView {
  private seen = new Set<string>()
  onTick: (id: string, ticked: boolean) => void = () => {}
  onSelect: (key: string | null) => void = () => {}

  /** A row or heading was dragged to another place (slice 15). */
  onArrange: (op: Op) => void = () => {}
  private board: Board | null = null
  private drag: { key: string; el: HTMLElement; sx: number; sy: number; moved: boolean; op: Op | null } | null = null
  /** The newest board that arrived while something was being dragged. */
  private waiting: { board: Board; selected: string | null } | null = null

  constructor(private el: HTMLElement) {
    const win = el.ownerDocument.defaultView!
    win.addEventListener('pointermove', (e) => this.dragMove(e))
    win.addEventListener('pointerup', () => this.dragEnd(true))
    win.addEventListener('pointercancel', () => this.dragEnd(false))
    // The click that ends a drag isn't a selection.
    el.addEventListener(
      'click',
      (e) => {
        if (!this.justDropped) return
        e.stopPropagation()
        e.preventDefault()
      },
      true,
    )
  }

  private justDropped = false

  private grab(el: HTMLElement, key: string): void {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as Element).closest('button')) return
      this.drag = { key, el, sx: e.clientX, sy: e.clientY, moved: false, op: null }
    })
  }

  private dragMove(e: PointerEvent): void {
    const d = this.drag
    if (!d) return
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return
      d.moved = true
      d.el.classList.add('held')
      this.el.classList.add('dragging')
    }
    this.unmark()
    d.op = this.dropAt(e.clientX, e.clientY, d.key)
  }

  private unmark(): void {
    for (const x of this.el.querySelectorAll('.drop-before, .drop-after')) x.classList.remove('drop-before', 'drop-after')
  }

  /** The change a drop here means; the row or heading it lands by is marked. */
  private dropAt(x: number, y: number, key: string): Op | null {
    const secs = [...this.el.querySelectorAll<HTMLElement>('section')]
    const off = (r: DOMRect) => Math.hypot(Math.max(0, r.left - x, x - r.right), Math.max(0, r.top - y, y - r.bottom))
    if (!secs.length) return null
    const i = secs.reduce((best, s, k) => (off(s.getBoundingClientRect()) < off(secs[best].getBoundingClientRect()) ? k : best), 0)
    const head = (s: HTMLElement | undefined) => s?.querySelector<HTMLElement>('h2')
    const cat = this.board?.categories.find((c) => `cat:${c.key}` === head(secs[i])?.dataset.key)
    if (!cat) return null
    const middle = (el: Element) => {
      const r = el.getBoundingClientRect()
      return (r.top + r.bottom) / 2
    }
    if (key.startsWith('cat:')) {
      const above = y < middle(secs[i])
      secs[i].classList.add(above ? 'drop-before' : 'drop-after')
      return { kind: 'catorder', ref: key, before: head(above ? secs[i] : secs[i + 1])?.dataset.key ?? null }
    }
    const rows = [...secs[i].querySelectorAll<HTMLElement>('li[data-key]:not(.also)')]
    const next = rows.find((r) => y < middle(r))
    if (next) next.classList.add('drop-before')
    else (rows[rows.length - 1] ?? head(secs[i])!).classList.add('drop-after')
    return { kind: 'order', ref: key, category: cat.name, before: next?.dataset.key ?? null }
  }

  private dragEnd(drop: boolean): void {
    const d = this.drag
    this.drag = null
    if (!d?.moved) return
    this.justDropped = true
    setTimeout(() => (this.justDropped = false), 0)
    d.el.classList.remove('held')
    this.el.classList.remove('dragging')
    this.unmark()
    const late = this.waiting
    this.waiting = null
    if (late) this.render(late.board, late.selected)
    if (drop && d.op) this.onArrange(d.op)
  }

  render(board: Board, selected: string | null): void {
    if (this.drag?.moved) return void (this.waiting = { board, selected })
    this.board = board
    const doc = this.el.ownerDocument
    const wrap = doc.createElement('div')
    wrap.className = 'list-inner'
    const h = doc.createElement('h1')
    h.textContent = board.title
    wrap.append(h)
    for (const c of board.categories) {
      const items = itemsInOrder(board, c.key)
      const sec = doc.createElement('section')
      const h2 = doc.createElement('h2')
      h2.textContent = c.name
      h2.dataset.key = `cat:${c.key}`
      h2.classList.toggle('linked', !!c.link)
      if (selected === `cat:${c.key}`) h2.classList.add('selected')
      this.grab(h2, `cat:${c.key}`)
      h2.addEventListener('click', () => this.onSelect(`cat:${c.key}`))
      sec.append(h2)
      const ul = doc.createElement('ul')
      const row = (it: Item, depth: number, also: boolean) => {
        const li = doc.createElement('li')
        li.dataset.key = it.id
        if (it.link) li.classList.add('linked')
        if (also) li.classList.add('also')
        if (depth > 1) li.style.marginLeft = `${(depth - 1) * 28}px`
        if (!this.seen.has(it.id)) li.classList.add('new')
        if (it.ticked) li.classList.add('ticked')
        if (it.synth) {
          li.classList.add('synth')
          li.title = "The model's own thinking, not something anyone said"
        }
        if (it.ticked && it.tickedBy === 'model') li.classList.add('auto')
        if (selected === it.id) li.classList.add('selected')
        const box = doc.createElement('button')
        box.className = 'tickbox'
        box.setAttribute('aria-label', it.ticked ? `Untick ${it.text}` : `Tick ${it.text}`)
        box.setAttribute('aria-pressed', String(it.ticked))
        box.textContent = it.ticked ? '✓' : ''
        box.addEventListener('click', (e) => {
          e.stopPropagation()
          this.onTick(it.id, !it.ticked)
        })
        const text = doc.createElement('span')
        text.className = 'text'
        text.textContent = shownText(it)
        const id = doc.createElement('span')
        id.className = 'id'
        id.textContent = it.id
        li.append(box, text)
        if (also) {
          const tag = doc.createElement('span')
          tag.className = 'also-tag'
          tag.textContent = 'also'
          li.append(tag)
        }
        li.append(id)
        li.addEventListener('click', () => this.onSelect(it.id))
        if (!also) this.grab(li, it.id)
        ul.append(li)
        // Relations show under the item they start from (slice 14), in its own category only.
        if (!also)
          for (const r of board.relations ?? []) {
            if (r.from !== it.id) continue
            const to = board.items.find((x) => x.id === r.to)
            if (!to) continue
            const rel = doc.createElement('li')
            rel.className = 'rel'
            rel.dataset.for = r.id
            if (depth > 0) rel.style.marginLeft = `${depth * 28 + 4}px`
            rel.textContent = `${r.label || 'relates to'} → ${to.text}`
            ul.append(rel)
          }
      }
      for (const { item: it, depth } of items) row(it, depth, false)
      for (const it of alsoIn(board, c.key)) row(it, 1, true)
      sec.append(ul)
      wrap.append(sec)
    }
    this.el.replaceChildren(wrap)
    this.seen = new Set(board.items.map((i) => i.id))
  }
}
