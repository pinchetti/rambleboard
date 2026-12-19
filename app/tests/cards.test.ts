import { Store } from '../src/board'
import { CARD_H, CARD_W, Cards, cardSpot } from '../src/cardLife'
import { CANVAS_H, CANVAS_W, overlaps } from '../src/geometry'

function deferredMaker() {
  const pending: { prompt: string; ok: (html: string) => void; fail: (msg: string) => void }[] = []
  const make = (prompt: string) =>
    new Promise<string>((ok, fail) => pending.push({ prompt, ok, fail: (m) => fail(new Error(m)) }))
  return { make, pending }
}

describe('card lifecycle', () => {
  it('places a generating card, then fills it when the HTML arrives', async () => {
    const store = new Store()
    const { make, pending } = deferredMaker()
    const placed: string[] = []
    const cards = new Cards(store, make, (id) => placed.push(id))
    const done = cards.request('how a context window fills up')
    expect(placed).toEqual(['C1'])
    expect(store.board.cards[0]).toMatchObject({ id: 'C1', status: 'generating', w: CARD_W, h: CARD_H })
    pending[0].ok('<p>hi</p>')
    await done
    expect(store.board.cards[0]).toMatchObject({ status: 'ready', html: '<p>hi</p>' })
  })

  it('marks a failed card and retries it with the same prompt', async () => {
    const store = new Store()
    const { make, pending } = deferredMaker()
    const cards = new Cards(store, make)
    const first = cards.request('inbox sorting')
    pending[0].fail('model timed out')
    await first
    expect(store.board.cards[0]).toMatchObject({ status: 'failed', error: 'model timed out' })
    const again = cards.retry('C1')
    expect(store.board.cards[0].status).toBe('generating')
    expect(pending[1].prompt).toBe('inbox sorting')
    pending[1].ok('<p>sorted</p>')
    await again
    expect(store.board.cards[0]).toMatchObject({ status: 'ready', html: '<p>sorted</p>' })
  })

  it('does nothing when a card closed while generating comes back', async () => {
    const store = new Store()
    const { make, pending } = deferredMaker()
    const cards = new Cards(store, make)
    const done = cards.request('slow one')
    cards.close('C1')
    pending[0].ok('<p>late</p>')
    await done
    expect(store.board.cards).toHaveLength(0)
  })

  it('puts library cards on the board ready, without calling the maker', () => {
    const store = new Store()
    const { make, pending } = deferredMaker()
    const cards = new Cards(store, make)
    cards.fromLibrary('Context window', '<p>ready</p>')
    expect(store.board.cards[0]).toMatchObject({ status: 'ready', html: '<p>ready</p>' })
    expect(pending).toHaveLength(0)
  })

  it('moves and resizes through the store, so undo puts it back', () => {
    const store = new Store()
    const cards = new Cards(store, async () => '')
    cards.fromLibrary('A', 'x')
    const before = { ...store.board.cards[0] }
    cards.move('C1', 10, 20, 500, 300)
    expect(store.board.cards[0]).toMatchObject({ x: 10, y: 20, w: 500, h: 300 })
    store.undo()
    expect(store.board.cards[0]).toMatchObject({ x: before.x, y: before.y, w: before.w })
  })

  it('fills four corner slots without overlap, then cascades', () => {
    const store = new Store()
    const cards = new Cards(store, async () => '')
    for (let i = 0; i < 5; i++) cards.fromLibrary(`card ${i}`, 'x')
    const cs = store.board.cards
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(overlaps(cs[i], cs[j], 0)).toBe(false)
    expect(cs[0].x + cs[0].w).toBe(CANVAS_W - 20)
    expect(cs[4]).toMatchObject({ x: cs[3].x + 48, y: Math.min(CANVAS_H - CARD_H - 20, cs[3].y + 48) })
  })

  it('keeps cards off the diagram when there is room', () => {
    const store = new Store()
    store.apply({ kind: 'shape', shape: { kind: 'box', x: 1000, y: 40, w: 300, h: 100 } }, 'person')
    const spot = cardSpot(store.board)
    expect(overlaps(spot, store.board.shapes[0], 0)).toBe(false)
  })
})
