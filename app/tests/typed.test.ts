import { describe, expect, it } from 'vitest'
import { emptyBoard, Store } from '../src/board'
import type { Clock, View } from '../src/brain'
import type { Said } from '../src/fusion'
import { TypedLines } from '../src/typed'

/** A clock that only moves when the test says so. */
class FakeClock implements Clock {
  t = 100_000
  private timers: { at: number; fn: () => void; id: number }[] = []
  private nextId = 1
  now(): number {
    return this.t
  }
  after(ms: number, fn: () => void): () => void {
    const id = this.nextId++
    this.timers.push({ at: this.t + ms, fn, id })
    return () => (this.timers = this.timers.filter((x) => x.id !== id))
  }
  advance(ms: number): void {
    const end = this.t + ms
    for (;;) {
      const due = this.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]
      if (!due) break
      this.timers = this.timers.filter((x) => x !== due)
      this.t = Math.max(this.t, due.at)
      due.fn()
    }
    this.t = end
  }
}

function setup(view: View = 'map') {
  const store = new Store(emptyBoard('Shop'))
  const clock = new FakeClock()
  const heard: { p: Said; source: string }[] = []
  const said: string[] = []
  const logs: string[] = []
  const state = { selected: null as string | null, view }
  const typed = new TypedLines({
    store,
    hear: (p, source) => heard.push({ p, source }),
    said: (t) => said.push(t),
    selected: () => state.selected,
    view: () => state.view,
    log: (m) => logs.push(m),
    clock,
  })
  return { store, clock, heard, said, logs, state, typed }
}

const texts = (s: Store) => s.board.items.map((i) => i.text)
const lines = ['add #new1 "Ads" in "Money"', 'add #new2 "Reels" in "Social"', 'add #new3 "Blog" in "Social"']

describe('typed lines', () => {
  it('"> words" are heard as speech, as the presenter on the canvas', () => {
    const { typed, heard, said, store, state } = setup()
    typed.line('> Board, apply the chalkboard style', 'person')
    expect(heard[0].p.text).toBe('Board, apply the chalkboard style')
    expect(heard[0].source).toBe('room')
    expect(said).toEqual(['Board, apply the chalkboard style'])
    expect(store.board.items).toEqual([])
    state.view = 'canvas'
    typed.line('> a box', 'person')
    expect(heard[1].source).toBe('presenter')
  })

  it('plain text with a canvas shape selected labels it', () => {
    const { typed, store, state } = setup()
    store.apply({ kind: 'shape', shape: { kind: 'box', x: 0, y: 0, w: 100, h: 60 } }, 'person')
    state.selected = 'S1'
    typed.line('Claude does "the" inbox', 'person') // has quotes: an op line, not a label
    typed.line('Claude', 'person')
    expect(store.board.shapes[0].label).toBe('Claude')
  })

  it('plain text is a new item, filed under the selected heading', () => {
    const { typed, store, state } = setup()
    typed.line('add "Ads" in "Money"', 'person')
    state.selected = 'cat:money'
    typed.line('Newsletter sponsors', 'person')
    expect(store.board.items.map((i) => [i.text, i.category])).toEqual([
      ['Ads', 'money'],
      ['Newsletter sponsors', 'money'],
    ])
  })

  it('says what it refused', () => {
    const { typed, logs } = setup()
    typed.line('remove #9', 'person')
    expect(logs[0]).toMatch(/^refused: remove #9/)
  })

  it('several lines from the model stream in one at a time', () => {
    const { typed, store, clock } = setup()
    typed.lines(lines.join('\n'), 'model')
    expect(texts(store)).toEqual(['Ads'])
    clock.advance(700)
    expect(texts(store)).toEqual(['Ads', 'Reels'])
    clock.advance(1400)
    expect(texts(store)).toEqual(['Ads', 'Reels', 'Blog'])
    expect(typed.streaming).toBe(false)
  })

  it('stop() ends a stream, so the rest never lands (e.g. on another slide)', () => {
    const { typed, store, clock } = setup()
    let done = false
    typed.stream(lines, 1000, () => (done = true))
    expect(typed.streaming).toBe(true)
    typed.stop()
    clock.advance(5000)
    expect(texts(store)).toEqual(['Ads'])
    expect(done).toBe(false)
    expect(typed.streaming).toBe(false)
  })

  it('a new stream ends the one before it', () => {
    const { typed, store, clock } = setup()
    typed.stream(lines, 1000)
    typed.stream(['add #new1 "Tax" in "Money"'], 1000)
    clock.advance(5000)
    expect(texts(store)).toEqual(['Ads', 'Tax'])
  })
})
