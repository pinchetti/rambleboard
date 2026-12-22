import { Store } from '../src/board'
import { Brain, HOLD_MS, PAUSE_MS, PARTNER_GAP_MS, type BrainUI, type Clock } from '../src/brain'
import type { OpsRequest, PartnerRequest } from '../src/api'
import type { Instant } from '../src/commands'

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

class Scripted<R> {
  calls: { req: R; answer: (lines: string) => void }[] = []
  port = (req: R, onText: (chunk: string) => void): Promise<void> =>
    new Promise((resolve) => {
      this.calls.push({ req, answer: (lines) => (onText(lines + '\n'), resolve()) })
    })
}

const settle = () => new Promise((r) => setTimeout(r, 0))

function setup(opts: { partnerOn?: boolean; proactive?: boolean; chips?: number } = {}) {
  const clock = new FakeClock()
  const scribe = new Scripted<OpsRequest>()
  const partner = new Scripted<PartnerRequest>()
  const store = new Store()
  const ran: Instant[] = []
  const streamed: { pause: boolean; text: string }[] = []
  const state = { on: opts.partnerOn ?? true, proactive: opts.proactive ?? true, chips: opts.chips ?? 0 }
  const ui: BrainUI = {
    view: () => 'map',
    run: (c) => ran.push(c),
    card: () => {},
    log: () => {},
    busy: () => {},
    partner: {
      on: () => state.on,
      proactive: () => state.proactive,
      chips: () => state.chips,
      deck: () => 'DECK TEXT',
      stream: (pause) => {
        const rec = { pause, text: '' }
        streamed.push(rec)
        return { push: (c: string) => void (rec.text += c), end: () => {} }
      },
    },
  }
  const brain = new Brain(store, ui, { clock, ops: scribe.port, partner: partner.port })
  const say = (text: string) => brain.hear({ text, start: clock.now() - 1500, end: clock.now() }, 'room')
  const present = (text: string) => brain.hear({ text, start: clock.now() - 1500, end: clock.now() }, 'presenter')
  return { clock, scribe, partner, store, brain, ran, streamed, state, say, present }
}

describe('routing to the partner', () => {
  it('"Board, …" goes to the partner with the whole deck (REQ-003)', async () => {
    const { clock, scribe, partner, say, streamed } = setup()
    say('Board, compare the ideas on slide 1: common themes and differences')
    clock.advance(HOLD_MS)
    expect(scribe.calls).toHaveLength(0)
    expect(partner.calls).toHaveLength(1)
    const req = partner.calls[0].req
    expect(req.trigger).toBe('directed')
    expect(req.instruction).toBe('compare the ideas on slide 1: common themes and differences')
    expect(req.deck).toBe('DECK TEXT')
    partner.calls[0].answer('slide "Themes"')
    await settle()
    expect(streamed).toEqual([{ pause: false, text: 'slide "Themes"\n' }])
  })

  it('with the partner off, "Board, …" goes to the scribe as before (REQ-021)', () => {
    const { clock, scribe, partner, say } = setup({ partnerOn: false })
    say('Board, group those under admin')
    clock.advance(HOLD_MS)
    expect(partner.calls).toHaveLength(0)
    expect(scribe.calls[0].req.mode).toBe('directed')
  })

  it('room speech still goes to the scribe in batches (REQ-001)', () => {
    const { clock, scribe, partner, say } = setup()
    say('My inbox is a disaster')
    say('and I never post on Instagram')
    clock.advance(0)
    expect(scribe.calls).toHaveLength(1)
    expect(scribe.calls[0].req.mode).toBe('room')
    expect(scribe.calls[0].req.speech).toBe('My inbox is a disaster\nand I never post on Instagram')
    expect(partner.calls).toHaveLength(0)
  })

  it('accepting a chip asks the partner to do it (REQ-011)', () => {
    const { clock, partner, brain } = setup()
    brain.accept('Looks like pros and cons. Restructure?')
    clock.advance(0)
    expect(partner.calls[0].req.trigger).toBe('directed')
    expect(partner.calls[0].req.instruction).toContain('Looks like pros and cons. Restructure?')
    expect(partner.calls[0].req.instruction).toMatch(/accepted/i)
  })

  it('a bare "yes" in push-to-talk accepts a chip; in the room it does not (REQ-011)', () => {
    const { clock, scribe, ran, present, say } = setup({ chips: 1 })
    present('yes please')
    expect(ran).toEqual([{ kind: 'yes' }])
    say('yes')
    clock.advance(0)
    expect(ran).toHaveLength(1)
    expect(scribe.calls[0].req.speech).toBe('yes')
  })
})

describe('proactive suggestions (REQ-017)', () => {
  const ramble = (say: (t: string) => void, clock: FakeClock) => {
    say('the upside is it is cheap')
    clock.advance(1000)
    say('the downside is the time it takes')
    clock.advance(1000)
    say('another plus is people love it')
  }

  it('looks after a pause, in its own lane, and only for suggestions', async () => {
    const { clock, partner, scribe, say, streamed } = setup()
    ramble(say, clock)
    clock.advance(PAUSE_MS - 1)
    expect(partner.calls).toHaveLength(0)
    clock.advance(1)
    expect(partner.calls).toHaveLength(1)
    expect(partner.calls[0].req.trigger).toBe('pause')
    expect(partner.calls[0].req.instruction).toBeUndefined()
    // the scribe is not held up by the partner's look
    expect(scribe.calls.length).toBeGreaterThanOrEqual(1)
    scribe.calls[0].answer('')
    await settle()
    say('one more thing about email')
    clock.advance(4000)
    expect(scribe.calls).toHaveLength(2)
    partner.calls[0].answer('suggest "Looks like pros and cons. Restructure?"')
    await settle()
    expect(streamed[0].pause).toBe(true)
  })

  it('does not look with fewer than three phrases, when switched off, or with a chip showing', () => {
    for (const o of [{ phrases: 2 }, { proactive: false }, { chips: 1 }, { partnerOn: false }]) {
      const { clock, partner, say } = setup(o)
      const n = (o as { phrases?: number }).phrases ?? 3
      for (let i = 0; i < n; i++) say(`phrase number ${i} about things`)
      clock.advance(PAUSE_MS + 10)
      expect(partner.calls, JSON.stringify(o)).toHaveLength(0)
    }
  })

  it('waits for quiet: new speech pushes the look back', () => {
    const { clock, partner, say } = setup()
    ramble(say, clock)
    clock.advance(PAUSE_MS - 1000)
    say('and one more point')
    clock.advance(1500)
    expect(partner.calls).toHaveLength(0)
    clock.advance(PAUSE_MS)
    expect(partner.calls).toHaveLength(1)
  })

  it('looks at most once every PARTNER_GAP_MS', async () => {
    const { clock, partner, say } = setup()
    ramble(say, clock)
    clock.advance(PAUSE_MS)
    partner.calls[0].answer('')
    await settle()
    ramble(say, clock)
    clock.advance(PAUSE_MS)
    expect(partner.calls).toHaveLength(1)
    clock.advance(PARTNER_GAP_MS)
    ramble(say, clock)
    clock.advance(PAUSE_MS)
    expect(partner.calls).toHaveLength(2)
  })
})

describe('the partner / scribe toggle', () => {
  it('routes "Board, …" by the mode at the moment it is heard', () => {
    const { clock, scribe, partner, say, state } = setup()
    state.on = false // scribe mode
    say('Board, group those under admin')
    clock.advance(HOLD_MS)
    expect(scribe.calls.map((c) => c.req.mode)).toEqual(['directed'])
    scribe.calls[0].answer('')
    return settle().then(() => {
      state.on = true // partner mode
      say('Board, compare slide 1 and slide 2')
      clock.advance(HOLD_MS)
      expect(partner.calls).toHaveLength(1)
      expect(scribe.calls).toHaveLength(1)
    })
  })

  it('in scribe mode the partner never looks on its own', () => {
    const { clock, partner, say, state } = setup()
    state.on = false
    for (const t of ['one point here', 'another point there', 'and a third point']) say(t)
    clock.advance(PAUSE_MS + PARTNER_GAP_MS)
    expect(partner.calls).toHaveLength(0)
  })
})
