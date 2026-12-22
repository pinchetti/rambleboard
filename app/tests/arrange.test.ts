/** Slice 15, without a page: asking for cards, delivering them, and arranging. Spec: docs/arrange.spec.md */
import { Store, emptyBoard, itemsInOrder, upgradeBoard } from '../src/board'
import { Cards } from '../src/cardLife'
import { resizeCard, keepInReach } from '../src/cards'
import { asksForCard, classify, saidToBoard } from '../src/commands'
import { applyPins, dropAt, freeRoom, pinFor, type DropCat } from '../src/arrange'
import { mindmapLayout } from '../src/layout'
import { newDeck } from '../src/deck'
import { DeckSession } from '../src/session'
import { shotPlan } from '../src/camera'
import { cardBoxes } from '../src/slides'
import { TypedLines } from '../src/typed'

const card = (prompt: string) => ({ kind: 'card', prompt })

describe('asking for a card (REQ-001..REQ-006)', () => {
  it.each([
    ['Board, create a card explaining the card feature', 'the card feature'],
    ['Board, make a new card about inbox sorting.', 'inbox sorting'],
    ['Board, make me a card on tokens', 'tokens'],
    ['Board, add an explainer card for prompts', 'prompts'],
    ['Board, new card: how email works', 'how email works'],
    ['Board, could you please create a card showing how a context window fills up?', 'how a context window fills up'],
    ['Board, make a card how tokens work', 'how tokens work'],
    ['Board, animate a context window filling up', 'an animation of a context window filling up'],
    ['Board, create an animation of a jar filling up', 'an animation of a jar filling up'],
    ['Board, make an animated explainer about tokens', 'an animated explainer about tokens'],
    ['Board, show me how a context window fills up', 'how a context window fills up'],
  ])('%s', (said, prompt) => expect(classify(said)).toEqual(card(prompt)))

  it('opens the card box when there is no subject', () => {
    for (const s of ['Board, new card', 'Board, create a card.', 'Board, add a card'])
      expect(classify(s), s).toEqual({ kind: 'instant', cmd: { kind: 'cardbox' } })
  })

  it('leaves other uses of the word alone', () => {
    expect(classify('Board, add a card reader under Shop').kind).toBe('directed')
    expect(classify('create a card explaining tokens').kind).toBe('content')
    expect(asksForCard('we need a card reader')).toBe(false)
    expect(asksForCard('add a card reader')).toBe(false)
    expect(asksForCard('create a card explaining tokens')).toBe(true)
    expect(asksForCard('show me the invoices')).toBe(false)
  })

  it('knows typed words said to the board from an item that starts with Board', () => {
    expect(saidToBoard('Board, show me tokens')).toBe(true)
    expect(saidToBoard('hey board, undo')).toBe(true)
    expect(saidToBoard('Board: too many meetings')).toBe(false)
    expect(saidToBoard('Board meeting notes')).toBe(false)
  })

  it('typed requests go to the board; other typed lines stay items', () => {
    const store = new Store()
    const heard: string[] = []
    const t = new TypedLines({ store, hear: (p) => heard.push(p.text), selected: () => null, view: () => 'map', log: () => {} })
    t.line('Board, show me tokens', 'person')
    t.line('create a card explaining the card feature', 'person')
    t.line('Board: too many meetings', 'person')
    expect(heard).toEqual(['Board, show me tokens', 'Board, create a card explaining the card feature'])
    expect(store.board.items.map((i) => i.text)).toEqual(['too many meetings'])
  })
})

function deferred() {
  const calls: { ok(h: string): void; fail(m: string): void }[] = []
  return { calls, make: () => new Promise<string>((ok, no) => calls.push({ ok, fail: (m) => no(new Error(m)) })) }
}
function deck() {
  const session = new DeckSession(newDeck(emptyBoard('One')), { picture: () => [], save: () => {} })
  const d = deferred()
  return { session, ...d, cards: new Cards(session.store, d.make, undefined, session) }
}

describe('delivering a card (REQ-011..REQ-013)', () => {
  it('goes to the slide it was asked from, not the open one with the same card id', async () => {
    const { session, calls, cards } = deck()
    const first = session.current.id
    const a = cards.request('jar')
    session.add('Two')
    const b = cards.request('clock')
    calls[0].ok('JAR')
    await a
    expect(session.store.board.cards[0]).toMatchObject({ prompt: 'clock', status: 'generating' })
    calls[1].ok('CLOCK')
    await b
    expect(session.store.board.cards[0]).toMatchObject({ prompt: 'clock', html: 'CLOCK' })
    session.open(first)
    expect(session.store.board.cards[0]).toMatchObject({ prompt: 'jar', status: 'ready', html: 'JAR' })
  })

  it('reports a failure on the slide it was asked from', async () => {
    const { session, calls, cards } = deck()
    const first = session.current.id
    const a = cards.request('jar')
    session.add('Two')
    calls[0].fail('no model')
    await a
    expect(session.store.board.cards).toHaveLength(0)
    session.open(first)
    expect(session.store.board.cards[0]).toMatchObject({ status: 'failed', error: 'no model' })
  })

  it('undo after it arrives takes the card off, never back to drawing; redo brings it back finished', async () => {
    const { session, calls, cards } = deck()
    const a = cards.request('jar')
    session.store.applyLine('add "Tea"', 'person')
    calls[0].ok('JAR')
    await a
    session.undo()
    expect(session.store.board.cards[0].status).toBe('ready')
    session.undo()
    expect(session.store.board.cards).toHaveLength(0)
    session.store.redo()
    expect(session.store.board.cards[0]).toMatchObject({ status: 'ready', html: 'JAR' })
  })

  it('a card undone before a new one is asked for never fills the new one', async () => {
    const { session, calls, cards } = deck()
    const a = cards.request('jar')
    session.undo()
    void cards.request('clock')
    calls[0].ok('JAR')
    await a
    expect(session.store.board.cards[0]).toMatchObject({ id: 'C1', prompt: 'clock', status: 'generating' })
  })

  it('a card half made when the page was reloaded says so', () => {
    const s = new Store()
    s.apply({ kind: 'card', card: { prompt: 'x', status: 'generating', html: '', x: 0, y: 0, w: 640, h: 400 } }, 'person')
    expect(upgradeBoard(s.board).cards[0]).toMatchObject({ status: 'failed', error: expect.stringContaining('reloaded') })
  })
})

describe('cards in the deck (REQ-017)', () => {
  const withCard = () => {
    const s = new Store()
    s.applyLine('add "Tea"', 'person')
    s.apply({ kind: 'card', card: { prompt: 'x', status: 'ready', html: 'H', x: 800, y: 450, w: 400, h: 225 } }, 'person')
    return s
  }
  it('sit on the map when nothing is drawn, on the drawing when something is', () => {
    const s = withCard()
    expect(shotPlan(s.board)).toEqual(['map'])
    expect(cardBoxes(s.board, 'map', 1600, 900)).toEqual([{ x: 0.5, y: 0.5, w: 0.25, h: 0.25, html: 'H' }])
    s.apply({ kind: 'shape', shape: { kind: 'box', x: 0, y: 0, w: 50, h: 50 } }, 'person')
    expect(shotPlan(s.board)).toEqual(['map', 'canvas'])
    expect(cardBoxes(s.board, 'map', 1600, 900)).toEqual([])
    expect(cardBoxes(s.board, 'canvas', 1600, 900)).toHaveLength(1)
  })
  it('keep their place when the map is wider than the canvas', () => {
    // 3200 x 900: the canvas is centred with 800 each side.
    expect(cardBoxes(withCard().board, 'map', 3200, 900)[0]).toMatchObject({ x: 0.5, w: 0.125 })
  })
})

describe('card edges (REQ-020, REQ-021)', () => {
  const r = { x: 100, y: 100, w: 640, h: 400 }
  it('resizes from the side that is dragged', () => {
    expect(resizeCard(r, 'e', 50, 99)).toEqual({ x: 100, y: 100, w: 690, h: 400 })
    expect(resizeCard(r, 'w', 50, 0)).toEqual({ x: 150, y: 100, w: 590, h: 400 })
    expect(resizeCard(r, 'n', 0, -20)).toEqual({ x: 100, y: 80, w: 640, h: 420 })
    expect(resizeCard(r, 'se', 10, 20)).toEqual({ x: 100, y: 100, w: 650, h: 420 })
  })
  it('stops at the smallest size with the far side still in place', () => {
    expect(resizeCard(r, 'nw', 5000, 5000)).toEqual({ x: 500, y: 340, w: 240, h: 160 })
  })
  it('keeps the bar within reach', () => {
    const k = keepInReach({ ...r, x: 9000, y: -500 })
    expect(k.x).toBeLessThan(1600)
    expect(k.y).toBe(0)
  })
})

describe('room for cards (REQ-015)', () => {
  it('is the biggest space beside them, or everything when too little is left', () => {
    expect(freeRoom([])).toEqual({ x: 0, y: 0, w: 1, h: 1 })
    expect(freeRoom([{ x: 0.6, y: 0, w: 0.4, h: 0.4 }])).toEqual({ x: 0, y: 0, w: 0.6, h: 1 })
    expect(freeRoom([{ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }])).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })
})

function board() {
  const s = new Store()
  for (const l of ['add "a" in "Left"', 'add "b" in "Left"', 'add "c" in "Left"', 'add "x" in "Right"', 'add "a1" under #1']) expect(s.applyLine(l, 'person').ok).toBe(true)
  return s
}
const auto = (s: Store) =>
  mindmapLayout(s.board.categories.map((c) => { const o = itemsInOrder(s.board, c.key); return { key: c.key, items: o.map((e) => e.item.id), depths: o.map((e) => e.depth) } }))
const ids = (s: Store, c: string) => itemsInOrder(s.board, c).map((e) => `${e.item.id}/${e.depth}`)

describe('reordering (REQ-032, REQ-037, REQ-040..REQ-042)', () => {
  it('puts an item and its branch before another, or last', () => {
    const s = board()
    expect(s.apply({ kind: 'order', ref: '#1', category: 'Left', before: '#3' }, 'person').ok).toBe(true)
    expect(ids(s, 'left')).toEqual(['#2/1', '#1/1', '#5/2', '#3/1'])
    s.apply({ kind: 'order', ref: '#2', category: 'Left', before: null }, 'person')
    expect(ids(s, 'left')).toEqual(['#1/1', '#5/2', '#3/1', '#2/1'])
    s.undo()
    expect(ids(s, 'left')).toEqual(['#2/1', '#1/1', '#5/2', '#3/1'])
  })
  it('moves to another heading with its branch, and takes the level of the row it lands on', () => {
    const s = board()
    s.apply({ kind: 'order', ref: '#1', category: 'Right', before: '#4' }, 'person')
    expect(ids(s, 'right')).toEqual(['#1/1', '#5/2', '#4/1'])
    s.apply({ kind: 'order', ref: '#3', category: 'Right', before: '#5' }, 'person')
    expect(ids(s, 'right')).toEqual(['#1/1', '#3/2', '#5/2', '#4/1'])
  })
  it('refuses a loop, the model, and a drop that changes nothing', () => {
    const s = board()
    expect(s.apply({ kind: 'order', ref: '#1', category: 'Left', before: '#5' }, 'person').ok).toBe(false)
    expect(s.apply({ kind: 'order', ref: '#1', category: 'Left', before: null }, 'model').ok).toBe(false)
    expect(s.apply({ kind: 'order', ref: '#1', category: 'Left', before: '#2' }, 'person').error).toContain('already there')
    expect(s.apply({ kind: 'pin', ref: '#1', shape: 'radial', pin: { x: 1, y: 1, s: 1 } }, 'model').ok).toBe(false)
  })
  it('reorders headings', () => {
    const s = board()
    s.apply({ kind: 'catorder', ref: 'cat:right', before: 'cat:left' }, 'person')
    expect(s.board.categories.map((c) => c.key)).toEqual(['right', 'left'])
    s.apply({ kind: 'catorder', ref: 'cat:right', before: null }, 'person')
    expect(s.board.categories.map((c) => c.key)).toEqual(['left', 'right'])
  })
})

describe('places that stay (REQ-030, REQ-031, REQ-034, REQ-035)', () => {
  const place = (s: Store) => applyPins(auto(s), s.board, 'radial', true)

  it('without pins the layout is untouched', () => {
    const s = board()
    expect(place(s).pos).toEqual(auto(s))
  })
  it('a moved heading takes its items; other headings stay', () => {
    const s = board(), a = auto(s)
    s.apply({ kind: 'pin', ref: 'cat:left', shape: 'radial', pin: { x: 400, y: 100, s: 1 } }, 'person')
    const { pos } = place(s)
    expect(pos.get('cat:left')).toMatchObject({ x: 400, y: 100 })
    expect(pos.get('#2')!.x - 400).toBe(a.get('#2')!.x - a.get('cat:left')!.x)
    expect(pos.get('#4')).toEqual(a.get('#4'))
  })
  it('across the title its items turn to the outer side', () => {
    const s = board()
    s.apply({ kind: 'pin', ref: 'cat:left', shape: 'radial', pin: { x: -400, y: 0, s: 1 } }, 'person')
    const { pos } = place(s)
    expect(pos.get('cat:left')!.side).toBe(-1)
    expect(pos.get('#2')).toMatchObject({ side: -1, x: -400 - 170 })
  })
  it('a moved item takes what is under it, follows its heading, and ignores new neighbours', () => {
    const s = board()
    const head = place(s).pos.get('cat:left')!
    s.apply({ kind: 'pin', ref: '#1', shape: 'radial', pin: pinFor({ x: 700, y: -300 }, 40, head, true) }, 'person')
    const one = place(s)
    expect(one.pos.get('#1')).toMatchObject({ x: 680, y: -300, side: 1 })
    expect(one.pos.get('#5')).toMatchObject({ x: 708, y: -252 })
    expect(one.loose).toEqual(new Set(['#1', '#5']))
    s.applyLine('add "new" in "Right"', 'model')
    expect(place(s).pos.get('#1')).toMatchObject({ x: 680, y: -300 })
  })
  it('is kept in the saved board, renamed with its heading, dropped when refiled, and cleared by tidy', () => {
    const s = board()
    const pin = { x: 5, y: 5, s: 1 as const }
    s.apply({ kind: 'pin', ref: '#1', shape: 'radial', pin }, 'person')
    s.apply({ kind: 'pin', ref: 'cat:left', shape: 'radial', pin }, 'person')
    s.apply({ kind: 'catrename', from: 'Left', to: 'West' }, 'person')
    expect(upgradeBoard(JSON.parse(JSON.stringify(s.board))).pins.radial).toEqual({ '#1': pin, 'cat:west': pin })
    s.applyLine('move #1 to "Right"', 'person')
    expect(s.board.pins.radial).toEqual({ 'cat:west': pin })
    s.apply({ kind: 'pin', ref: '#2', shape: 'graph', pin }, 'person')
    s.apply({ kind: 'tidy', shape: 'radial' }, 'person')
    expect(s.board.pins.radial).toBeUndefined()
    expect(s.board.pins.graph).toEqual({ '#2': pin })
  })
})

describe('where a drop goes (REQ-032, REQ-033)', () => {
  const row = (id: string, x: number, y: number) => ({ id, x, y, w: 80, side: 1 as const })
  const radial: DropCat[] = [
    { key: 'l', x: 250, y: 0, w: 100, side: 1, items: [row('#1', 420, -24), row('#2', 420, 24)] },
    { key: 'r', x: -250, y: 0, w: 100, side: -1, items: [] },
  ]
  it('in a column: that place in the order', () => {
    expect(dropAt('radial', radial, { x: 465, y: -60, w: 80 }, 'l')).toMatchObject({ category: 'l', before: '#1' })
    expect(dropAt('radial', radial, { x: 465, y: 0, w: 80 }, 'l')).toMatchObject({ category: 'l', before: '#2' })
    expect(dropAt('radial', radial, { x: 465, y: 60, w: 80 }, 'l')).toMatchObject({ category: 'l', before: null })
    expect(dropAt('radial', radial, { x: -465, y: 0, w: 80 }, 'l')).toMatchObject({ category: 'r', before: null })
  })
  it('on another heading: filed there; in open space: it stays', () => {
    expect(dropAt('radial', radial, { x: -250, y: 5, w: 80 }, 'l')).toMatchObject({ category: 'r', before: null })
    expect(dropAt('radial', radial, { x: 0, y: 300, w: 80 }, 'l')).toBeNull()
    expect(dropAt('graph', radial, { x: 465, y: 0, w: 80 }, 'l')).toBeNull()
    expect(dropAt('graph', radial, { x: 250, y: 0, w: 80 }, 'l'), 'its own heading: just a place').toBeNull()
  })
  it('in columns: always the nearest column', () => {
    const cols: DropCat[] = [
      { key: 'a', x: 130, y: 0, w: 80, side: 1, items: [row('#1', 0, 56), row('#2', 0, 104)] },
      { key: 'b', x: 460, y: 0, w: 80, side: 1, items: [] },
    ]
    expect(dropAt('columns', cols, { x: 40, y: 80, w: 80 }, 'b')).toMatchObject({ category: 'a', before: '#2' })
    expect(dropAt('columns', cols, { x: 480, y: 900, w: 80 }, 'a')).toMatchObject({ category: 'b', before: null })
  })
  it('in steps: before or after the nearest one', () => {
    const steps: DropCat[] = [{ key: 's', x: 0, y: 0, w: 0, side: 1, items: [row('#1', 0, 20), row('#2', 150, 20), row('#3', 300, 20)] }]
    expect(dropAt('sequence', steps, { x: 160, y: 25, w: 80 }, 's')).toMatchObject({ category: 's', before: '#2' })
    expect(dropAt('sequence', steps, { x: 215, y: 25, w: 80 }, 's')).toMatchObject({ category: 's', before: '#3' })
    expect(dropAt('sequence', steps, { x: 900, y: 25, w: 80 }, 's')).toMatchObject({ category: 's', before: null })
  })
})
