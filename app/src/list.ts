import type { Board } from './types'
import { itemsInOrder, shownText } from './board'

/** The same items as the mind map, as a grouped checklist. */
export class ListView {
  private seen = new Set<string>()
  onTick: (id: string, ticked: boolean) => void = () => {}
  onSelect: (key: string | null) => void = () => {}

  constructor(private el: HTMLElement) {}

  render(board: Board, selected: string | null): void {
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
      h2.addEventListener('click', () => this.onSelect(`cat:${c.key}`))
      sec.append(h2)
      const ul = doc.createElement('ul')
      for (const { item: it, depth } of items) {
        const li = doc.createElement('li')
        li.dataset.key = it.id
        if (it.link) li.classList.add('linked')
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
        li.append(box, text, id)
        li.addEventListener('click', () => this.onSelect(it.id))
        ul.append(li)
      }
      sec.append(ul)
      wrap.append(sec)
    }
    this.el.replaceChildren(wrap)
    this.seen = new Set(board.items.map((i) => i.id))
  }
}
