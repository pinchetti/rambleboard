import { makeCard } from './api'
import type { CardResult } from './board'
import type { Store } from './board'
import { CANVAS_H, CANVAS_W, freeSpot, overlaps, type Rect } from './geometry'
import type { Board } from './types'

/** Turns a prompt into card HTML. The service in the app; a fake in tests. */
export type CardMaker = (prompt: string) => Promise<string>

export const CARD_W = 640
export const CARD_H = 400
const CASCADE = 48

const EDGE = 20

/** Four corner slots that fit side by side: top right first, since diagrams grow from the middle. */
function slots(): Rect[] {
  const right = CANVAS_W - CARD_W - EDGE, bottom = CANVAS_H - CARD_H - EDGE
  return [
    { x: right, y: EDGE, w: CARD_W, h: CARD_H },
    { x: right, y: bottom, w: CARD_W, h: CARD_H },
    { x: EDGE, y: EDGE, w: CARD_W, h: CARD_H },
    { x: EDGE, y: bottom, w: CARD_W, h: CARD_H },
  ]
}

/**
 * Where a new card goes: a corner slot clear of everything; else any spot clear of everything;
 * else a corner slot clear of other cards (over the diagram); else cascade from the last card.
 */
export function cardSpot(board: Board): Rect {
  const { shapes, cards } = board
  const clear = (r: Rect, against: Rect[]) => !against.some((t) => overlaps(r, t, 0))
  const all = [...shapes, ...cards]
  const open = slots().find((r) => clear(r, all))
  if (open) return open
  const free = freeSpot(CARD_W, CARD_H, all)
  if (clear(free, all)) return free
  const overDiagram = slots().find((r) => clear(r, cards))
  if (overDiagram) return overDiagram
  const last = cards[cards.length - 1]
  return {
    x: Math.min(CANVAS_W - CARD_W - EDGE, last.x + CASCADE),
    y: Math.min(CANVAS_H - CARD_H - EDGE, last.y + CASCADE),
    w: CARD_W,
    h: CARD_H,
  }
}

/**
 * A card's life on the board: placed as "generating", then "ready" or "failed"; failed cards
 * can be retried; people move, resize and close them. Every change goes through the store, so
 * undo covers cards too.
 */
export class Cards {
  constructor(
    private store: Store,
    private make: CardMaker = makeCard,
    /** Called when a card lands on the board, e.g. to switch to the canvas. */
    private onPlaced: (id: string) => void = () => {},
    /** The deck, so a card reaches the slide it was asked from even when another is open. */
    private deck?: { readonly current: { id: string }; settleCard(page: string, id: string, prompt: string, r: CardResult): void },
  ) {}

  /** Ask for a generated card. Resolves once it is ready or has failed. */
  async request(prompt: string): Promise<string | undefined> {
    const id = this.place(prompt, 'generating')
    if (id) await this.fill(id, prompt)
    return id
  }

  /** Put a ready-made card (from the library) on the board. */
  fromLibrary(name: string, html: string): string | undefined {
    return this.place(name, 'ready', html)
  }

  async retry(id: string): Promise<void> {
    const c = this.store.board.cards.find((x) => x.id === id)
    if (!c) return
    this.store.settleCard(id, c.prompt, { status: 'generating', html: '', error: undefined, startedAt: Date.now() })
    await this.fill(id, c.prompt)
  }

  move(id: string, x: number, y: number, w?: number, h?: number): void {
    this.store.apply({ kind: 'place', ref: id, x, y, w, h }, 'person')
  }

  close(id: string): void {
    this.store.applyLine(`remove ${id}`, 'person')
  }

  private place(prompt: string, status: 'generating' | 'ready', html = ''): string | undefined {
    const r = this.store.apply({ kind: 'card', card: { prompt, status, html, ...(status === 'generating' ? { startedAt: Date.now() } : {}), ...cardSpot(this.store.board) } }, 'person')
    if (r.created) this.onPlaced(r.created)
    return r.created
  }

  private async fill(id: string, prompt: string): Promise<void> {
    const page = this.deck?.current.id
    // If the card was closed while it was being made, there is nothing to put right.
    const settle = (r: CardResult) => (page ? this.deck!.settleCard(page, id, prompt, r) : this.store.settleCard(id, prompt, r))
    try {
      settle({ status: 'ready', html: await this.make(prompt), error: undefined })
    } catch (e) {
      settle({ status: 'failed', html: '', error: (e as Error).message })
    }
  }
}
