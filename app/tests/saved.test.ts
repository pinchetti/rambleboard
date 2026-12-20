import { describe, expect, it } from 'vitest'
import { applyOp, emptyBoard } from '../src/board'
import { addPage, deckToSave, newDeck } from '../src/deck'
import { BUILT_IN } from '../src/theme'
import { deckFile, deckFileName, memoryKeeper, readDeckFile, SavedDeck, type Keeper } from '../src/saved'
import type { Board, Slide } from '../src/types'

const shot = (id: string): Slide => ({ id, title: id, view: 'map', svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', w: 1600, h: 900, cards: [] })

function withItems(title: string, ...texts: string[]): Board {
  let b = emptyBoard(title)
  for (const t of texts) b = applyOp(b, { kind: 'add', text: t, category: 'Work' }, 'person').board
  return b
}

/** Two board slides and a picture; the second board is open. */
function sample() {
  const d = newDeck(withItems('Plan', 'Email'))
  const two = addPage(d, withItems('Growth', 'Ads'))
  d.pages.push({ id: 'P9', board: null, shots: [shot('P9')] })
  d.nextPage = 10
  d.current = two.id
  d.theme = BUILT_IN[1]
  return d
}

/** A keeper that is full: every write throws. */
const fullKeeper = (data: Record<string, string> = {}): Keeper => ({ get: (k) => data[k] ?? null, set: () => { throw new Error('QuotaExceededError') } })

describe('the saved deck in browser storage', () => {
  it('starts with one empty slide when nothing is kept', () => {
    const d = new SavedDeck(memoryKeeper()).open()
    expect(d.pages).toHaveLength(1)
    expect(d.pages[0].board!.items).toEqual([])
  })

  it('gives back what was kept: the deck, and the open board from its own save', () => {
    const k = memoryKeeper()
    const saved = new SavedDeck(k)
    const d = sample()
    saved.keepDeck(deckToSave(d))
    saved.keepBoard(withItems('Growth', 'Ads', 'Newer item'))
    const back = new SavedDeck(k).open()
    expect(back.current).toBe(d.current)
    expect(back.pages.map((p) => p.id)).toEqual(d.pages.map((p) => p.id))
    expect(back.pages[1].board!.items.map((i) => i.text)).toEqual(['Ads', 'Newer item'])
    expect(back.pages[0].board!.title).toBe('Plan')
    expect(back.theme?.name).toBe(BUILT_IN[1].name)
  })

  it('opens a deck kept by an older version under the same names', () => {
    const k = memoryKeeper({ 'rambleboard:board': JSON.stringify({ ...withItems('Old', 'x'), slides: [shot('P1')], nextSlide: 2 }) })
    const d = new SavedDeck(k).open()
    expect(d.pages.map((p) => p.id)).toEqual(['P1', 'P2'])
    expect(d.pages[1].board!.items[0].text).toBe('x')
  })

  it('shrugs off broken storage', () => {
    const d = new SavedDeck(memoryKeeper({ 'rambleboard:board': '{nope', 'rambleboard:deck': 'null}' })).open()
    expect(d.pages).toHaveLength(1)
  })

  it('says what could not be kept when storage is full, but not the board', () => {
    const said: string[] = []
    const saved = new SavedDeck(fullKeeper(), (w) => said.push(w))
    saved.keepBoard(emptyBoard())
    saved.keepDeck(deckToSave(sample()))
    saved.styles.write([])
    expect(said).toEqual(['the slides', 'the style for next time'])
  })

  it('keeps the view, the sidebar and the imported styles', () => {
    const k = memoryKeeper()
    const s = new SavedDeck(k)
    expect(s.view).toBe('map')
    expect(s.sidebar).toBe(true)
    s.view = 'canvas'
    s.sidebar = false
    s.styles.write([{ name: 'Mine' } as never])
    const again = new SavedDeck(k)
    expect(again.view).toBe('canvas')
    expect(again.sidebar).toBe(false)
    expect(again.styles.read()).toEqual([{ name: 'Mine' }])
    expect(new SavedDeck(memoryKeeper({ 'rambleboard:board:view': 'nonsense' })).view).toBe('map')
  })

  it('replaces the kept deck with an opened one, whole', () => {
    const k = memoryKeeper()
    new SavedDeck(k).keepDeck(deckToSave(newDeck(emptyBoard('Mine'))))
    const opened = sample()
    expect(new SavedDeck(k).replace(opened)).toBe(true)
    const back = new SavedDeck(k).open()
    expect(back.pages.map((p) => p.board?.title ?? null)).toEqual(['Plan', 'Growth', null])
    expect(back.current).toBe(opened.current)
  })

  it('leaves the old deck as it was when the opened one does not fit', () => {
    const data: Record<string, string> = {}
    const k = memoryKeeper(data)
    const s = new SavedDeck(k)
    s.keepBoard(withItems('Mine', 'keep me'))
    s.keepDeck(deckToSave(newDeck(emptyBoard('Mine'))))
    let writes = 0
    const flaky: Keeper = { get: k.get, set: (n, v) => { if (++writes === 2) throw new Error('full'); k.set(n, v) } }
    const said: string[] = []
    expect(new SavedDeck(flaky, (w) => said.push(w)).replace(sample())).toBe(false)
    expect(said).toEqual(['the opened deck'])
    expect(new SavedDeck(k).open().pages[0].board!.items[0].text).toBe('keep me')
  })
})

describe('the .rambleboard file', () => {
  it('carries the whole deck, with the open board as it is now', () => {
    const d = sample()
    const now = withItems('Growth', 'Ads', 'Typed just now')
    const back = readDeckFile(deckFile(d, now))
    expect(back.pages.map((p) => p.id)).toEqual(['P1', 'P2', 'P9'])
    expect(back.current).toBe('P2')
    expect(back.pages[1].board!.items.map((i) => i.text)).toEqual(['Ads', 'Typed just now'])
    expect(back.pages[0].board!.items[0].text).toBe('Email')
    expect(back.pages[2].shots[0].id).toBe('P9')
    expect(back.theme?.name).toBe(BUILT_IN[1].name)
    expect(back.nextPage).toBe(d.nextPage)
  })

  it('goes from file to browser storage and back unchanged', () => {
    const k = memoryKeeper()
    const d = sample()
    new SavedDeck(k).replace(readDeckFile(deckFile(d, d.pages[1].board!)))
    const back = new SavedDeck(k).open()
    expect(JSON.parse(deckFile(back, back.pages[1].board!))).toEqual(JSON.parse(deckFile(d, d.pages[1].board!)))
  })

  it('refuses anything that is not a deck file', () => {
    expect(() => readDeckFile('not json')).toThrow('isn’t a Rambleboard deck')
    expect(() => readDeckFile(JSON.stringify(emptyBoard()))).toThrow('isn’t a Rambleboard deck')
    expect(() => readDeckFile(JSON.stringify({ format: 'rambleboard-deck', version: 1, deck: { pages: [{ id: 'P1', board: null, shots: [] }], current: 'P1' } }))).toThrow('no slide to open')
  })

  it('is named after the deck', () => {
    expect(deckFileName('Q1 plan: growth!')).toBe('q1-plan-growth.rambleboard')
    expect(deckFileName('')).toBe('deck.rambleboard')
  })
})
