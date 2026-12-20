/**
 * The deck (slice 10): every slide is its own board. One page is open at a time, and its board
 * lives in the Store while it is; the others keep their board, plus the pictures taken when
 * they were last left, which is what the sidebar and the exports show.
 */
import { upgradeBoard } from './board'
import type { Board, Slide } from './types'
import { validTheme, type Theme } from './theme'

export interface Page {
  /** "P1", "P2"... never reused. */
  id: string
  /** null: a picture saved by an older version. It can be presented, not edited. */
  board: Board | null
  /** The page as slides: its map, and its drawing when it has one. */
  shots: Slide[]
  /** The page whose label this one was made from. */
  from?: string
}

export interface Deck {
  /** The deck's style (slice 11). None: the default look. */
  theme?: Theme
  pages: Page[]
  /** The open page. */
  current: string
  nextPage: number
}

const num = (id: string) => Number(id.slice(1)) || 0

export function newDeck(board: Board): Deck {
  return { pages: [{ id: 'P1', board, shots: [] }], current: 'P1', nextPage: 2 }
}

/**
 * The saved deck, with the open page's board taken from `board` (it is saved more often).
 * With no deck saved yet, an older version's board: its slides become picture pages and the
 * board itself the open page after them.
 */
export function loadDeck(raw: unknown, board: Board): Deck {
  const d = raw as Partial<Deck> | null
  if (d && Array.isArray(d.pages) && typeof d.current === 'string') {
    const pages: Page[] = d.pages.map((p) => ({ ...p, board: p.board ? upgradeBoard(p.board) : null, shots: p.shots ?? [] }))
    const open = pages.find((p) => p.id === d.current) ?? pages.find((p) => p.board)
    if (open) {
      open.board = board
      const next = Math.max(d.nextPage ?? 1, ...pages.map((p) => num(p.id) + 1))
      const theme = validTheme(d.theme) ?? undefined
      return { pages, current: open.id, nextPage: next, ...(theme ? { theme } : {}) }
    }
  }
  const legacy = board.slides ?? []
  let next = Math.max(board.nextSlide ?? 1, ...legacy.map((s) => num(s.id) + 1))
  const pages: Page[] = legacy.map((s) => ({ id: s.id, board: null, shots: [{ ...s, page: s.id }] }))
  const id = `P${next++}`
  pages.push({ id, board: { ...board, slides: [] }, shots: [] })
  return { pages, current: id, nextPage: next }
}

export const pageOf = (d: Deck, id: string | undefined): Page | undefined => d.pages.find((p) => p.id === id)
export const openPage = (d: Deck): Page => pageOf(d, d.current)!
export const pageNumber = (d: Deck, id: string): number => d.pages.findIndex((p) => p.id === id) + 1
export const pageTitle = (p: Page): string => p.board?.title ?? p.shots[0]?.title ?? p.id

/** Where a new page goes: after the open page and the pages made from it, so those stay in the order they were made. */
function insertIndex(d: Deck): number {
  let i = d.pages.findIndex((p) => p.id === d.current)
  const family = new Set([d.current])
  while (i + 1 < d.pages.length && family.has(d.pages[i + 1].from ?? '')) family.add(d.pages[++i].id)
  return i + 1
}

/** A new page after the open one (and its family). Doesn't open it. */
export function addPage(d: Deck, board: Board, from?: string): Page {
  const p: Page = { id: `P${d.nextPage++}`, board, shots: [], ...(from ? { from } : {}) }
  d.pages.splice(insertIndex(d), 0, p)
  return p
}

export function movePage(d: Deck, id: string, to: number): void {
  const i = d.pages.findIndex((p) => p.id === id)
  if (i < 0) return
  const [p] = d.pages.splice(i, 1)
  d.pages.splice(Math.max(0, Math.min(d.pages.length, to)), 0, p)
}

/**
 * Take a page out of the deck, and the links to it out of the pages that aren't open (the open
 * board's links are the caller's, through the Store, so they can be undone). Refused for the
 * last page that has a board. Returns the page to open when the open one was removed.
 */
export function removePage(d: Deck, id: string): { ok: boolean; open?: string } {
  const i = d.pages.findIndex((p) => p.id === id)
  if (i < 0) return { ok: false }
  const gone = d.pages[i]
  if (gone.board && !d.pages.some((p) => p !== gone && p.board)) return { ok: false }
  d.pages.splice(i, 1)
  for (const p of d.pages) {
    if (p.from === id) {
      if (gone.from) p.from = gone.from
      else delete p.from
    }
    if (p.board && p.id !== d.current) unlinkAll(p.board, id)
  }
  if (id !== d.current) return { ok: true }
  const near = [...d.pages.slice(i), ...d.pages.slice(0, i).reverse()].find((p) => p.board)!
  return { ok: true, open: near.id }
}

/** Labels on a board that open `page`, as refs for the pagelink op. */
export function linksTo(b: Board, page: string): string[] {
  return [
    ...b.items.filter((x) => x.link === page).map((x) => x.id),
    ...b.categories.filter((x) => x.link === page).map((x) => `cat:${x.key}`),
    ...b.shapes.filter((x) => x.link === page).map((x) => x.id),
  ]
}

function unlinkAll(b: Board, page: string): void {
  for (const x of [...b.items, ...b.categories, ...b.shapes]) if (x.link === page) delete x.link
}

/** Every slide in the deck, in order, each tagged with its page. */
export function deckSlides(d: Deck): Slide[] {
  return d.pages.flatMap((p) => p.shots.map((s) => ({ ...s, page: p.id })))
}

/** What to save. The open page's board is saved separately (more often), so it's left out here. */
export function deckToSave(d: Deck): Deck {
  return { ...d, pages: d.pages.map((p) => (p.id === d.current ? { ...p, board: null } : p)) }
}
