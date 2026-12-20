import { describe, expect, it } from 'vitest'
import { emptyBoard } from '../src/board'
import { deckToSave, loadDeck, newDeck, type Deck } from '../src/deck'
import { DeckSession, type SessionEvent } from '../src/session'
import type { Board, Slide } from '../src/types'

const shot = (id: string, title = id): Slide => ({ id, title, view: 'map', svg: '<svg/>', w: 1600, h: 900, cards: [] })

function session(deck: Deck = newDeck(emptyBoard('Shop'))) {
  const saved: Deck[] = []
  const events: SessionEvent[] = []
  const s = new DeckSession(deck, {
    picture: (b, page) => [{ ...shot(page, b.title), page }],
    save: (d) => saved.push(structuredClone(d)),
  })
  s.onChange((e) => events.push(e))
  return { s, saved, events }
}

const add = (s: DeckSession, text: string) => s.store.apply({ kind: 'add', text, category: 'Work' }, 'person')
const texts = (b: Board) => b.items.map((i) => i.text)

describe('the deck session', () => {
  it('opens a new slide with a clean board, and the old one keeps its labels', () => {
    const { s, events } = session()
    add(s, 'Plan')
    const { page } = s.add('Growth')
    expect(s.deck.current).toBe(page.id)
    expect(s.store.board.title).toBe('Growth')
    expect(s.store.board.items).toEqual([])
    expect(texts(s.deck.pages[0].board!)).toEqual(['Plan'])
    expect(events).toContain('opened')
  })

  it('keeps undo per slide across switches', () => {
    const { s } = session()
    add(s, 'Plan')
    const { page } = s.add('Growth')
    add(s, 'Ads')
    s.open('P1')
    expect(texts(s.store.board)).toEqual(['Plan'])
    s.store.undo()
    expect(texts(s.store.board)).toEqual([])
    s.open(page.id)
    expect(texts(s.store.board)).toEqual(['Ads'])
    s.store.undo()
    expect(texts(s.store.board)).toEqual([])
    s.open('P1')
    s.store.redo()
    expect(texts(s.store.board)).toEqual(['Plan'])
  })

  it('pictures the slide it leaves', () => {
    const { s } = session()
    s.add('Growth')
    expect(s.deck.pages[0].shots.map((x) => x.title)).toEqual(['Shop'])
  })

  it('a slide from a label: the label opens it, undoably, and it sits under this one', () => {
    const { s } = session()
    add(s, 'Growth')
    const { page, ok } = s.add('Growth', '#1')
    expect(ok).toBe(true)
    expect(page.from).toBe('P1')
    s.open('P1')
    expect(s.store.board.items[0].link).toBe(page.id)
    s.store.undo()
    expect(s.store.board.items[0].link).toBeUndefined()
  })

  it('removing a closed slide unlinks the label on the open board, undoably', () => {
    const { s } = session()
    add(s, 'Growth')
    const { page } = s.add('Growth', '#1')
    s.open('P1')
    expect(s.remove(page.id).ok).toBe(true)
    expect(s.deck.pages.map((p) => p.id)).toEqual(['P1'])
    expect(s.store.board.items[0].link).toBeUndefined()
    s.store.undo()
    expect(s.store.board.items[0].link).toBe(page.id) // the label comes back; it just opens nothing
  })

  it('removing the open slide opens its neighbour without picturing the removed one', () => {
    const { s, events } = session()
    add(s, 'Growth')
    const { page } = s.add('Growth', '#1')
    events.length = 0
    expect(s.remove(page.id).ok).toBe(true)
    expect(s.deck.current).toBe('P1')
    expect(texts(s.store.board)).toEqual(['Growth'])
    expect(s.store.board.items[0].link).toBeUndefined() // closed boards are unlinked in the deck
    expect(events).toEqual(['opened'])
  })

  it('refuses to remove the only slide with a board', () => {
    const { s } = session()
    expect(s.remove('P1')).toEqual({ ok: false, error: "that's the only slide with a board" })
  })

  it('renames the open slide undoably, a closed one straight away, a picture by its shots', () => {
    const d = loadDeck(null, { ...emptyBoard('Shop'), slides: [shot('P1', 'Old')], nextSlide: 2 })
    const { s } = session(d)
    s.rename(s.deck.current, 'Shop 2')
    expect(s.store.board.title).toBe('Shop 2')
    s.store.undo()
    expect(s.store.board.title).toBe('Shop')
    s.rename('P1', 'Older')
    expect(s.deck.pages[0].shots[0].title).toBe('Older')
    s.add('Next') // P2 is closed now
    s.rename('P2', 'Shop 3')
    expect(s.deck.pages.find((p) => p.id === 'P2')!.board!.title).toBe('Shop 3')
  })

  it('shows a picture from an older version over the open board, without opening it', () => {
    const d = loadDeck(null, { ...emptyBoard('Shop'), slides: [shot('P1')], nextSlide: 2 })
    const { s, events } = session(d)
    expect(s.open('P1')).toBe(true)
    expect(s.deck.current).toBe('P2')
    expect(s.shown).toBe('P1')
    expect(s.shownPicture?.id).toBe('P1')
    expect(s.shownIndex()).toBe(0)
    expect(events).toEqual(['changed'])
    expect(s.open('P9')).toBe(false)
    s.open('P2')
    expect(s.shown).toBe('P2')
    expect(s.shownPicture).toBeUndefined()
  })

  it('an edit to the board, a new slide or removing the picture puts the board back on screen', () => {
    const d = loadDeck(null, { ...emptyBoard('Shop'), slides: [shot('P1')], nextSlide: 2 })
    const { s } = session(d)
    s.open('P1')
    add(s, 'Plan')
    expect(s.shown).toBe('P2')
    s.open('P1')
    const { page } = s.add('Growth')
    expect(s.shown).toBe(page.id)
    s.open('P1')
    s.store.undo() // undo isn't an edit made while looking at the picture: it stays
    expect(s.shown).toBe('P1')
    s.remove('P1')
    expect(s.shown).toBe(page.id)
    expect(s.shownPicture).toBeUndefined()
  })

  it('Present starts at the slide shown', () => {
    const d = loadDeck(null, { ...emptyBoard('Shop'), slides: [shot('P1')], nextSlide: 2 })
    const { s } = session(d)
    s.slides() // picture the open board
    expect(s.shownIndex()).toBe(1)
    s.open('P1')
    expect(s.shownIndex()).toBe(0)
  })

  it('saves without the open board, and reloads with it from the board save', () => {
    const { s, saved } = session()
    add(s, 'Plan')
    s.add('Growth')
    add(s, 'Ads')
    s.move('P2', 0)
    const last = saved.at(-1)!
    expect(last.pages.find((p) => p.id === last.current)!.board).toBeNull()
    const back = new DeckSession(loadDeck(last, s.store.board), { picture: () => [], save: () => {} })
    expect(back.deck.pages.map((p) => p.id)).toEqual(['P2', 'P1'])
    expect(texts(back.store.board)).toEqual(['Ads'])
    back.open('P1')
    expect(texts(back.store.board)).toEqual(['Plan'])
  })

  it('the export pictures the open slide as it is now', () => {
    const { s } = session()
    s.rename('P1', 'Shop, now')
    expect(s.slides().map((x) => x.title)).toEqual(['Shop, now'])
  })

  it('keeps the deck style and says so', () => {
    const { s, events, saved } = session()
    s.setTheme({ name: 'Clean' } as never)
    expect(s.theme?.name).toBe('Clean')
    s.setTheme(undefined)
    expect('theme' in s.deck).toBe(false)
    expect(events).toEqual(['changed', 'changed'])
    expect(deckToSave(s.deck)).toEqual(saved.at(-1))
  })
})

