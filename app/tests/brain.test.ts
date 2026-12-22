import { Store } from '../src/board'
import { Brain, HOLD_MS, ROOM_GAP_MS, type BrainUI, type Clock, type View } from '../src/brain'
import type { OpsRequest } from '../src/api'
import type { Instant } from '../src/commands'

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
  /** Move time forward, running due timers in order. */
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

/** Model replies the test controls: each call waits until the test answers it. */
class ScriptedModel {
  calls: { req: OpsRequest; answer: (lines: string) => void; fail: (msg: string) => void }[] = []
  port = (req: OpsRequest, onText: (chunk: string) => void): Promise<void> =>
    new Promise((resolve, reject) => {
      this.calls.push({
        req,
        answer: (lines) => {
          onText(lines + '\n')
          resolve()
        },
        fail: (msg) => reject(new Error(msg)),
      })
    })
}

/** Let pending promises (the model call and its finally) settle. */
const settle = () => new Promise((r) => setTimeout(r, 0))

function setup(view: View = 'map') {
  const clock = new FakeClock()
  const model = new ScriptedModel()
  const store = new Store()
  const ran: Instant[] = []
  const cards: string[] = []
  const logs: string[] = []
  const ui: BrainUI = {
    view: () => view,
    run: (c) => ran.push(c),
    card: (p) => cards.push(p),
    log: (m) => logs.push(m),
    busy: () => {},
  }
  const brain = new Brain(store, ui, { clock, ops: model.port })
  const say = (text: string, startOffset = -1500) =>
    brain.hear({ text, start: clock.now() + startOffset, end: clock.now() }, 'room')
  const present = (text: string) => brain.hear({ text, start: clock.now() - 1500, end: clock.now() }, 'presenter')
  return { clock, model, store, brain, ran, cards, logs, say, present }
}

describe('Brain', () => {
  it('batches room phrases heard together into one model call', () => {
    const { clock, model, say } = setup()
    say('My inbox is a disaster')
    say('and I never post on Instagram')
    clock.advance(0)
    expect(model.calls).toHaveLength(1)
    expect(model.calls[0].req.mode).toBe('room')
    expect(model.calls[0].req.speech).toBe('My inbox is a disaster\nand I never post on Instagram')
  })

  it('waits for the room gap before the next batch', async () => {
    const { clock, model, say } = setup()
    say('first problem')
    clock.advance(0)
    model.calls[0].answer('add "First problem" in "Other"')
    await settle()
    say('second problem')
    clock.advance(ROOM_GAP_MS - 100)
    expect(model.calls).toHaveLength(1)
    clock.advance(200)
    expect(model.calls).toHaveLength(2)
    expect(model.calls[1].req.speech).toBe('second problem')
  })

  it('keeps one call in flight and runs queued presenter speech after it', async () => {
    const { clock, model, present } = setup('canvas')
    present('Claude sits in the middle')
    present('and your files feed into it')
    clock.advance(0)
    expect(model.calls).toHaveLength(1)
    model.calls[0].answer('node "Claude" icon=model')
    await settle()
    clock.advance(0)
    expect(model.calls).toHaveLength(2)
    expect(model.calls[1].req.speech).toBe('and your files feed into it')
  })

  it('applies the model reply to the board as it streams', async () => {
    const { clock, model, store, say } = setup()
    say('newsletters bury the important emails')
    clock.advance(0)
    model.calls[0].answer('add "Newsletters bury important emails" in "Email"')
    await settle()
    expect(store.board.items.map((i) => i.text)).toEqual(['Newsletters bury important emails'])
  })

  it('gives speech around a fresh drawing to that drawing, not to the room', async () => {
    const { clock, model, store, brain, say } = setup('canvas')
    const r = store.apply({ kind: 'shape', shape: { kind: 'box', x: 100, y: 100, w: 200, h: 90 } }, 'person')
    brain.drew(r.created!, 'box', clock.now())
    clock.advance(500)
    say('and then if we add users over here', -400)
    clock.advance(0)
    expect(model.calls).toHaveLength(1)
    expect(model.calls[0].req.mode).toBe('shapes')
    expect(model.calls[0].req.shape_ids).toEqual([r.created])
    expect(model.calls[0].req.shapes).toContain('users over here')
    model.calls[0].answer(`label ${r.created} "Users" icon=users`)
    await settle()
    clock.advance(10_000)
    expect(model.calls).toHaveLength(1)
    expect(store.board.shapes[0].label).toBe('Users')
  })

  it('drops a drawing nobody talked about once its window closes', () => {
    const { clock, model, store, brain } = setup('canvas')
    const r = store.apply({ kind: 'shape', shape: { kind: 'box', x: 100, y: 100, w: 200, h: 90 } }, 'person')
    brain.drew(r.created!, 'box', clock.now())
    clock.advance(10_000)
    expect(model.calls).toHaveLength(0)
  })

  it('retries a failed room batch with the next one', async () => {
    const { clock, model, logs, say } = setup()
    say('chasing unpaid clients')
    clock.advance(0)
    model.calls[0].fail('offline')
    await settle()
    expect(logs.some((l) => l.includes('model call failed'))).toBe(true)
    say('booking calls takes forever')
    clock.advance(ROOM_GAP_MS)
    expect(model.calls).toHaveLength(2)
    expect(model.calls[1].req.speech).toBe('chasing unpaid clients\nbooking calls takes forever')
  })

  it('runs instant commands and card requests without a model call', () => {
    const { clock, model, ran, cards, say } = setup()
    say('Board, undo that.')
    say('Board, show me how a context window fills up.')
    clock.advance(10_000)
    expect(ran).toEqual([{ kind: 'undo' }])
    expect(cards).toEqual(['how a context window fills up'])
    expect(model.calls).toHaveLength(0)
  })

  it('sends wake-word instructions as directed calls with the canvas when drawing', () => {
    const { clock, model, say } = setup('canvas')
    say('Board, group these by who it affects')
    clock.advance(HOLD_MS)
    expect(model.calls[0].req.mode).toBe('directed')
    expect(model.calls[0].req.instruction).toBe('group these by who it affects')
    expect(model.calls[0].req.board).toContain('Canvas')
  })
})
