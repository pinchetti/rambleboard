/**
 * The saved deck: where the deck is kept between visits, and the .rambleboard file that carries
 * a whole deck to someone else. Both go through `loadDeck`, so a deck read back from either is
 * checked and upgraded the same way.
 *
 * Browser storage holds the deck in two parts: the open slide's board (written on every change)
 * and the rest of the deck (written when its shape changes). A file holds it in one piece.
 */
import { emptyBoard, upgradeBoard } from './board'
import { deckToSave, loadDeck, type Deck } from './deck'
import type { View } from './brain'
import type { Shelf } from './styles'
import type { Board } from './types'

/** Somewhere to keep strings by name: browser storage, or memory in tests. `set` may throw when full. */
export interface Keeper {
  get(name: string): string | null
  set(name: string, value: string): void
}

export const browserKeeper = (): Keeper => ({
  get: (k) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k, v) => localStorage.setItem(k, v),
})

export function memoryKeeper(data: Record<string, string> = {}): Keeper & { data: Record<string, string> } {
  return {
    data,
    get: (k) => data[k] ?? null,
    set: (k, v) => {
      data[k] = v
    },
  }
}

// The names older versions used, so a deck kept before this module still opens.
const BOARD = 'rambleboard:board'
const DECK = 'rambleboard:deck'
const STYLES = 'rambleboard:styles'
const VIEW = 'rambleboard:board:view'
const SIDEBAR = 'rambleboard:board:sidebar'

function parse(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export class SavedDeck {
  /**
   * @param full told what couldn't be kept when storage is full. The open board isn't reported:
   *   it is written on every change, and the board still works without it.
   */
  constructor(
    private keeper: Keeper,
    private full: (what: string) => void = () => {},
  ) {}

  private put(name: string, value: string): boolean {
    try {
      this.keeper.set(name, value)
      return true
    } catch {
      return false
    }
  }

  /** The kept deck; an older version's board becomes one; with nothing kept, a deck with one empty slide. */
  open(): Deck {
    const b = parse(this.keeper.get(BOARD))
    let board: Board
    try {
      board = b ? upgradeBoard(b as Board) : emptyBoard()
    } catch {
      board = emptyBoard()
    }
    return loadDeck(parse(this.keeper.get(DECK)), board)
  }

  /** The open slide's board, on every change. */
  keepBoard(board: Board): void {
    this.put(BOARD, JSON.stringify(board))
  }

  /** The rest of the deck (the open board left out: `deckToSave`). */
  keepDeck(d: Deck): void {
    if (!this.put(DECK, JSON.stringify(d))) this.full('the slides')
  }

  /** Keep a whole deck in place of this one (an opened file). False when it didn't fit. */
  replace(d: Deck): boolean {
    const open = d.pages.find((p) => p.id === d.current)?.board
    if (!open) return false
    const before = { board: this.keeper.get(BOARD), deck: this.keeper.get(DECK) }
    if (this.put(BOARD, JSON.stringify(open)) && this.put(DECK, JSON.stringify(deckToSave(d)))) return true
    // Half a deck is worse than the old one.
    if (before.board !== null) this.put(BOARD, before.board)
    if (before.deck !== null) this.put(DECK, before.deck)
    this.full('the opened deck')
    return false
  }

  /** The styles this browser has imported, for every deck. */
  get styles(): Shelf {
    return {
      read: () => parse(this.keeper.get(STYLES)) ?? [],
      write: (t) => {
        if (!this.put(STYLES, JSON.stringify(t))) this.full('the style for next time')
      },
    }
  }

  get view(): View {
    const v = this.keeper.get(VIEW)
    return v === 'list' || v === 'canvas' ? v : 'map'
  }

  set view(v: View) {
    this.put(VIEW, v)
  }

  get sidebar(): boolean {
    return this.keeper.get(SIDEBAR) !== 'off'
  }

  set sidebar(on: boolean) {
    this.put(SIDEBAR, on ? 'on' : 'off')
  }
}

// ── the .rambleboard file ─────────────────────────────────────────────

export const DECK_FILE = '.rambleboard'
const FORMAT = 'rambleboard-deck'

/** A whole deck as a file. `board` is the open slide's board as it is now (the deck's copy is out of date). */
export function deckFile(d: Deck, board: Board): string {
  const pages = d.pages.map((p) => (p.id === d.current ? { ...p, board } : p))
  return JSON.stringify({ format: FORMAT, version: 1, deck: { ...d, pages } })
}

/** The deck in a file. Throws with a message for people when it isn't one. */
export function readDeckFile(text: string): Deck {
  let f: { format?: unknown; deck?: Partial<Deck> } | null
  try {
    f = JSON.parse(text)
  } catch {
    throw new Error('That file isn’t a Rambleboard deck.')
  }
  const d = f?.deck
  if (f?.format !== FORMAT || !d || !Array.isArray(d.pages)) throw new Error('That file isn’t a Rambleboard deck.')
  const open = d.pages.find((p) => p?.id === d.current)?.board ?? d.pages.find((p) => p?.board)?.board
  if (!open) throw new Error('That deck has no slide to open.')
  return loadDeck(d, upgradeBoard(open))
}

/** A file name from the deck's title. */
export function deckFileName(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${slug || 'deck'}${DECK_FILE}`
}
