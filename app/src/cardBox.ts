/** The box behind "Card…" (slice 15): say what a card should show, try an example, or take a ready-made one. */

import { dressButton } from './controls'

const EXAMPLES = [
  'an animation of a context window filling up until the oldest messages fall out',
  'a before and after of a messy inbox being sorted',
  'a simple diagram of how a website, an AI model and your files connect',
]

export interface CardBoxDeps {
  /** Make a card of this. */
  ask(prompt: string): void
  /** Ready-made cards (the `cards/` folder). */
  library(): Promise<{ name: string; file: string }[]>
  /** Put a ready-made card on the board. */
  use(name: string, file: string): void
}

export class CardBox {
  private field: HTMLTextAreaElement
  private ready: HTMLElement

  constructor(private box: HTMLDialogElement, private deps: CardBoxDeps) {
    box.innerHTML = `<form method="dialog">
<h2>What should the card show?</h2>
<textarea rows="3" aria-label="What the card should show" placeholder="Describe a picture, an animation or an explainer"></textarea>
<div class="row"><button type="button" class="go">Make the card</button><button type="button" class="no">Cancel</button><span>Takes about 20 seconds. You can carry on meanwhile.</span></div>
<h3>For example</h3><ul class="examples"></ul>
<div class="ready"><h3>Ready-made (instant)</h3><ul></ul></div>
<p>By voice: “Board, create a card showing…” or “Board, animate…”</p></form>`
    dressButton(box.querySelector<HTMLElement>('.go')!, 'card')
    dressButton(box.querySelector<HTMLElement>('.no')!, 'no')
    this.field = box.querySelector('textarea')!
    this.ready = box.querySelector('.ready')!
    box.querySelector<HTMLElement>('.go')!.onclick = () => this.go()
    box.querySelector<HTMLElement>('.no')!.onclick = () => box.close()
    box.querySelector('.examples')!.append(
      ...EXAMPLES.map((text) =>
        this.choice(text, () => {
          this.field.value = text
          this.field.focus()
        }),
      ),
    )
    // Enter makes it; Shift+Enter is a new line.
    this.field.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
      e.preventDefault()
      this.go()
    })
    box.addEventListener('click', (e) => e.target === box && box.close())
  }

  private choice(text: string, run: () => void): HTMLLIElement {
    const li = document.createElement('li')
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'pick'
    b.textContent = text
    b.onclick = run
    li.append(b)
    return li
  }

  private go(): void {
    const text = this.field.value.trim()
    if (!text) return this.field.focus()
    this.box.close()
    this.field.value = ''
    this.deps.ask(text)
  }

  async open(): Promise<void> {
    if (!this.box.open) this.box.showModal()
    this.field.focus()
    const items = await this.deps.library()
    this.ready.hidden = !items.length
    this.ready.querySelector('ul')!.replaceChildren(
      ...items.map((i) =>
        this.choice(i.name, () => {
          this.box.close()
          this.deps.use(i.name, i.file)
        }),
      ),
    )
  }
}
