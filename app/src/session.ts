/**
 * The deck session: the deck, the Store and every slide's undo history, kept in step. The open
 * slide's board is the one in the Store (the deck's copy of it is out of date while it is open);
 * the others keep their own board and undo history until they are opened again. Everything that
 * opens, adds, renames, moves or removes a slide goes through here, so that rule lives in one place.
 */
import { applyOp, emptyBoard, linksTo, Store, withCardResult, type CardResult, type History } from './board'
import { cardsFor } from './slides'
import { addPage, deckSlides, deckToSave, movePage, openPage, pageOf, pageTitle, removePage, type Deck, type Page } from './deck'
import type { Theme } from './theme'
import type { Board, Slide } from './types'

export interface SessionDeps {
  /** Pictures of a board, as the slides of page `page` (the slide camera). */
  picture(board: Board, page: string): Slide[]
  /** Keep the deck (the open board is left out: the page saves it on every change). */
  save(deck: Deck): void
}

/**
 * opened: another slide is open (its board is in the Store). changed: the deck's slides, order,
 * pictures or style changed, or the slide shown did.
 */
export type SessionEvent = 'opened' | 'changed'

export interface Result {
  ok: boolean
  error?: string
}

export class DeckSession {
  readonly store: Store
  /** Undo histories of the slides that aren't open. */
  private histories = new Map<string, History>()
  private listeners: ((e: SessionEvent) => void)[] = []
  /** A picture slide shown over the open board, or null: the open board is shown. */
  private showing: string | null = null
  /** Slides the partner made, and the slide that was open when it did: undo goes back there. */
  private madeFrom = new Map<string, string>()

  constructor(
    readonly deck: Deck,
    private deps: SessionDeps,
  ) {
    this.store = new Store(openPage(deck).board!)
    // Editing the board means looking at it: a picture shown over it goes.
    this.store.subscribe((_, reason) => {
      if (reason === 'op' && this.showing) this.show(null)
    })
  }

  onChange(fn: (e: SessionEvent) => void): void {
    this.listeners.push(fn)
  }

  private emit(e: SessionEvent): void {
    this.save()
    for (const fn of this.listeners) fn(e)
  }

  save(): void {
    this.deps.save(deckToSave(this.deck))
  }

  get current(): Page {
    return openPage(this.deck)
  }

  /** The deck's title: its first slide's. */
  get title(): string {
    return pageTitle(this.deck.pages[0])
  }

  get theme(): Theme | undefined {
    return this.deck.theme
  }

  setTheme(t: Theme | undefined): void {
    if (t) this.deck.theme = t
    else delete this.deck.theme
    this.emit('changed')
  }

  /** The slide on screen: a picture slide shown over the board, or else the open one. */
  get shown(): string {
    return this.showing ?? this.deck.current
  }

  /** The picture slide shown over the board, if one is. */
  get shownPicture(): Page | undefined {
    return this.showing ? pageOf(this.deck, this.showing) : undefined
  }

  /** Where the shown slide starts among the deck's slides (for Present). */
  shownIndex(): number {
    return Math.max(0, deckSlides(this.deck).findIndex((s) => s.page === this.shown))
  }

  private show(id: string | null): void {
    if (this.showing === id) return
    this.showing = id
    this.emit('changed')
  }

  /**
   * Go to a slide: a board slide opens in place; a picture from an older version is shown over the
   * open board (it can be presented, not edited). False: no such slide, or nothing to show.
   */
  open(id: string): boolean {
    const target = pageOf(this.deck, id)
    if (!target) return false
    if (!target.board) {
      if (!target.shots.length) return false
      this.show(id)
      return true
    }
    this.show(null)
    if (id === this.deck.current) return true
    this.picture()
    this.switchTo(target)
    return true
  }

  /** Put `target`'s board in the Store, with its own undo history; the open one's goes to the deck. */
  private switchTo(target: Page, keepOpen = true): void {
    const cur = keepOpen ? pageOf(this.deck, this.deck.current) : undefined
    const board = this.store.board
    this.deck.current = target.id
    const history = this.store.swap(target.board!, this.histories.get(target.id))
    if (cur) {
      cur.board = board
      this.histories.set(cur.id, history)
    }
    this.histories.delete(target.id)
    this.emit('opened')
  }

  /**
   * A new, empty slide after this one (and the slides made from it), opened. From a label
   * (`fromRef`): the label opens it, undoably, and the new slide sits under this one.
   */
  add(title = 'New slide', fromRef?: string): Result & { page: Page } {
    const page = addPage(this.deck, emptyBoard(title), fromRef ? this.deck.current : undefined)
    let error: string | undefined
    if (fromRef) {
      const r = this.store.apply({ kind: 'pagelink', ref: fromRef, page: page.id }, 'person')
      if (!r.ok) error = r.error ?? 'could not link the label'
    }
    this.open(page.id)
    return { page, ok: !error, ...(error ? { error } : {}) }
  }

  /** A card has arrived: on the slide it was asked from, whether or not that is the open one (slice 15). */
  settleCard(page: string, id: string, prompt: string, result: CardResult): void {
    if (page === this.deck.current) return this.store.settleCard(id, prompt, result)
    const p = pageOf(this.deck, page)
    if (!p?.board) return
    const fix = (b: Board) => withCardResult(b, id, prompt, result)
    const h = this.histories.get(page)
    if (h) this.histories.set(page, { past: h.past.map(fix), future: h.future.map(fix) })
    p.board = fix(p.board)
    // Its pictures were taken when it was left: put the card on them.
    p.shots = p.shots.map((s) => ({ ...s, cards: cardsFor(p.board!, s) }))
    this.emit('changed')
  }

  /** Any board slide's board: the open one's is the Store's. */
  boardOf(id: string): Board | undefined {
    if (id === this.deck.current) return this.store.board
    return pageOf(this.deck, id)?.board ?? undefined
  }

  /**
   * A slide the thinking partner made (slice 12), after this one, opened. `template`: laid out
   * that way from the start. `link`: a label on the open slide that is to open it (a lens), set
   * by the session as "New slide from a label" does. `from`: the slide it was made from.
   */
  addFromModel(title: string, opts: { template?: string; link?: string; from?: string } = {}): Page {
    let board = emptyBoard(title)
    if (opts.template) {
      const r = applyOp(board, { kind: 'template', key: opts.template }, 'model')
      if (r.ok) board = r.board
    }
    const back = this.deck.current
    const page = addPage(this.deck, board, opts.from)
    page.madeBy = 'model'
    this.madeFrom.set(page.id, back)
    if (opts.link) this.store.apply({ kind: 'pagelink', ref: opts.link, page: page.id }, 'person')
    this.open(page.id)
    return page
  }

  /**
   * Undo on the open slide. Past the start of an empty slide the partner made, the slide goes
   * and the slide it was made from opens: everything the partner does can be undone.
   */
  undo(): boolean {
    if (this.store.undo()) return true
    const p = this.current
    const b = this.store.board
    if (p.madeBy !== 'model' || b.items.length || b.shapes.length || b.cards.length) return false
    const back = this.madeFrom.get(p.id)
    const r = removePage(this.deck, p.id)
    if (!r.ok || !r.open) return false
    this.histories.delete(p.id)
    this.madeFrom.delete(p.id)
    const to = back && pageOf(this.deck, back)?.board ? back : r.open
    this.switchTo(pageOf(this.deck, to)!, false)
    return true
  }

  /** The open slide's title changes undoably; another slide's straight away. */
  rename(id: string, title: string): Result {
    const p = pageOf(this.deck, id)
    const t = title.trim()
    if (!p || !t) return { ok: false, error: 'nothing to rename' }
    if (id === this.deck.current) {
      const r = this.store.apply({ kind: 'title', text: t }, 'person')
      return r.ok ? { ok: true } : { ok: false, error: r.error ?? 'could not rename' }
    }
    if (p.board) p.board = { ...p.board, title: t }
    else for (const s of p.shots) s.title = t
    this.emit('changed')
    return { ok: true }
  }

  move(id: string, to: number): void {
    movePage(this.deck, id, to)
    this.emit('changed')
  }

  /**
   * Take a slide out. Labels that opened it are unlinked (on the open board through the Store, so
   * that can be undone). Removing the open slide opens its nearest neighbour.
   */
  remove(id: string): Result {
    if (!pageOf(this.deck, id)) return { ok: false, error: 'no such slide' }
    const r = removePage(this.deck, id)
    if (!r.ok) return { ok: false, error: "that's the only slide with a board" }
    this.histories.delete(id)
    if (this.showing === id) this.showing = null
    if (r.open) {
      this.switchTo(pageOf(this.deck, r.open)!, false)
      return { ok: true }
    }
    for (const ref of linksTo(this.store.board, id)) this.store.apply({ kind: 'pagelink', ref, page: null }, 'person')
    this.emit('changed')
    return { ok: true }
  }

  /** Re-picture the open slide (for its thumbnail and the exports). */
  picture(): void {
    this.current.shots = this.deps.picture(this.store.board, this.deck.current)
  }

  /** Re-picture the open slide and tell the page, e.g. once the board has gone still. */
  repicture(): void {
    this.picture()
    this.emit('changed')
  }

  /** Every slide in the deck, with the open one pictured as it is now. */
  slides(): Slide[] {
    this.picture()
    return deckSlides(this.deck)
  }
}
