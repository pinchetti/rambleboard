/** Slice 15, second round: a rambled request for an animation, and either/or suggestions. Spec: docs/arrange.spec.md */
import { readFileSync } from 'node:fs'
import { Store } from '../src/board'
import { Brain, HOLD_MS, OFFER, type BrainUI, type Clock } from '../src/brain'
import { Chips, optionsIn } from '../src/chips'
import { classify, wantsVisual } from '../src/commands'
import { parseOp } from '../src/parse'
import { PartnerStream } from '../src/partner'
import { DeckSession } from '../src/session'
import { newDeck } from '../src/deck'
import { emptyBoard } from '../src/board'
import { sequenceLayout } from '../src/templates'
import type { OpsRequest, PartnerRequest } from '../src/api'

class FakeClock implements Clock {
  t = 100_000
  private timers: { at: number; fn: () => void }[] = []
  now() { return this.t }
  after(ms: number, fn: () => void) {
    const x = { at: this.t + ms, fn }
    this.timers.push(x)
    return () => void (this.timers = this.timers.filter((y) => y !== x))
  }
  advance(ms: number) {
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

function setup(partnerOn = true) {
  const clock = new FakeClock()
  const scribe: OpsRequest[] = [], partner: PartnerRequest[] = [], cards: string[] = [], visual: (string | undefined)[] = [], offers: string[] = []
  const store = new Store()
  const ui: BrainUI = {
    view: () => 'map', run: () => {}, card: (p) => cards.push(p), offer: (t) => offers.push(t), log: () => {}, busy: () => {},
    partner: { on: () => partnerOn, proactive: () => false, chips: () => 0, deck: () => '', stream: (_p, v) => (visual.push(v), { push: () => {}, end: () => {} }) },
  }
  const brain = new Brain(store, ui, { clock, ops: async (r) => void scribe.push(r), partner: async (r) => void partner.push(r) })
  /** A phrase said `gap` ms after the last one ended, taking a second. */
  const say = (text: string, gap = 900, source: 'room' | 'presenter' = 'room') => {
    clock.advance(gap + 1000)
    brain.hear({ text, start: clock.now() - 1000, end: clock.now() }, source)
  }
  return { clock, scribe, partner, cards, visual, offers, brain, say }
}

describe('a request said in several breaths (REQ-050)', () => {
  it('goes to the partner whole, and none of it is taken down as notes', () => {
    const { clock, scribe, partner, visual, say } = setup()
    say('Board, show money trickling down a pyramid from the Federal Reserve')
    say('and being paid right back up by the workers.')
    say('As an animation in a card.')
    expect(partner).toHaveLength(0)
    clock.advance(HOLD_MS)
    expect(partner.map((p) => p.instruction)).toEqual(['show money trickling down a pyramid from the Federal Reserve and being paid right back up by the workers. As an animation in a card.'])
    expect(visual[0]).toContain('pyramid')
    clock.advance(20_000)
    expect(scribe).toEqual([])
  })
  it('waits while someone is still talking', () => {
    const { clock, partner, brain, say } = setup()
    say('Board, compare these two')
    clock.advance(HOLD_MS - 100)
    brain.talking({ text: 'and then', start: clock.now() - 1000, end: clock.now() })
    clock.advance(HOLD_MS)
    expect(partner).toHaveLength(0)
    clock.advance(10_000)
    expect(partner).toHaveLength(1)
  })
  it('talk after a real gap is notes again', async () => {
    const { clock, scribe, partner, say } = setup()
    say('Board, compare these two')
    say('My inbox is a mess', 6000)
    await new Promise((r) => setTimeout(r, 0))
    clock.advance(5000)
    expect(partner[0].instruction).toBe('compare these two')
    expect(scribe[0].speech).toBe('My inbox is a mess')
  })
  it('a new "Board, …" ends the one before; typed requests do not wait', () => {
    const { partner, say } = setup()
    say('Board, compare these two')
    say('Board, sort the rest')
    expect(partner.map((p) => p.instruction)).toEqual(['compare these two'])
    const b = setup()
    b.brain.hear({ text: 'Board, compare these two', start: 0, end: b.clock.now(), typed: true }, 'room')
    expect(b.partner).toHaveLength(1)
  })
  it('without a partner the card is still made, from all of it', () => {
    const { clock, cards, scribe, say } = setup(false)
    say('Board, show money going down a pyramid')
    say('as an animation')
    clock.advance(HOLD_MS)
    expect(cards).toEqual(['show money going down a pyramid as an animation'])
    expect(scribe).toEqual([])
  })
})

describe('an animation mentioned without "Board," (REQ-055)', () => {
  it('is offered, not made; accepting it asks for a card of what was described', () => {
    const { clock, offers, partner, cards, say } = setup()
    say('Money trickles down a pyramid from the Federal Reserve')
    say('As an animation in a card.')
    clock.advance(1)
    expect(offers).toEqual([OFFER])
    expect([partner.length, cards.length]).toEqual([0, 0])
  })
  it('works without a partner', () => {
    const { cards, brain, say } = setup(false)
    say('Money trickles down a pyramid')
    say('As an animation in a card.')
    brain.accept(OFFER)
    expect(cards).toEqual(['Money trickles down a pyramid As an animation in a card.'])
  })
})

describe('knowing an animation is wanted (REQ-051)', () => {
  it.each(['turn this into an animation', 'I want an animated pyramid', 'put that in a card', 'show the steps as an animation', 'animate the pyramid'])('yes: %s', (s) => expect(wantsVisual(s)).toBe(true))
  it.each(['move the animation ideas to Marketing', 'add animation under Skills', 'group these by topic', 'make a heading for card payments'])('no: %s', (s) => expect(wantsVisual(s)).toBe(false))
  it('a spoken card request keeps working', () => expect(classify('Board, show me tokens')).toEqual({ kind: 'card', prompt: 'tokens' }))

  const stream = (visual?: string) => {
    const session = new DeckSession(newDeck(emptyBoard('One')), { picture: () => [], save: () => {} })
    const cards: string[] = []
    const ps = new PartnerStream({ session, suggest: () => {}, card: (p) => cards.push(p), log: () => {} }, { visual })
    return { session, cards, ps }
  }
  it('then only a card comes out: no script written as steps', () => {
    const { session, cards, ps } = stream('money down a pyramid')
    ps.push('slide "Script"\nadd "1. Fed issues money" in "Steps"\ncard "Dollar signs fall down a pyramid, then rise"\n')
    ps.end()
    expect(cards).toEqual(['Dollar signs fall down a pyramid, then rise'])
    expect(session.deck.pages).toHaveLength(1)
    expect(session.store.board.items).toEqual([])
  })
  it('and one is made even when the partner sends none', () => {
    const { cards, ps } = stream('money down a pyramid')
    ps.push('template "process"\n')
    ps.end()
    expect(cards).toEqual(['money down a pyramid'])
  })
})

describe('suggestions with a choice (REQ-052)', () => {
  it('carry their options', () => {
    expect(parseOp('suggest "Which goes on slide 3?" "Malaysia" "The animation"', { partner: true })).toEqual({ ok: true, op: { kind: 'suggest', text: 'Which goes on slide 3?', options: ['Malaysia', 'The animation'] } })
    expect(parseOp('suggest "Restructure?"', { partner: true })).toEqual({ ok: true, op: { kind: 'suggest', text: 'Restructure?' } })
  })
  it('an either/or question without options is split into them', () => {
    expect(optionsIn("Card 3 is empty - should it hold slide 2's malaysian context or the animation script?")).toEqual(["Slide 2's malaysian context", 'The animation script'])
    expect(optionsIn('Looks like pros and cons. Restructure?')).toEqual([])
    expect(optionsIn('Want this as a timeline or not?')).toEqual([])
  })
  it('are chosen by click, by number or by name; a plain yes does not guess', () => {
    const c = new Chips()
    c.add('Which?', ['Malaysia', 'The animation'])
    expect(c.accept()).toBeUndefined()
    expect(c.list).toHaveLength(1)
    expect(c.pick('the second one')).toEqual({ text: 'Which?', option: 'The animation' })
    c.add('Which?', ['Malaysia', 'The animation'])
    expect(c.pick('move the inbox')).toBeUndefined()
    expect(c.pick('the animation please')).toEqual({ text: 'Which?', option: 'The animation' })
    c.add('Which?', ['Malaysia', 'The animation'])
    expect(c.pick('option 1')?.option).toBe('Malaysia')
  })
})

describe('reading a process (REQ-053, REQ-054)', () => {
  it('long steps wrap before the row gets too wide', () => {
    const pos = sequenceLayout(Array.from({ length: 4 }, (_, i) => ({ id: `#${i}`, w: 460 })))
    expect(new Set([...pos].filter(([k]) => k !== 'root').map(([, p]) => p.y)).size).toBe(2)
  })
  it('every colour the stylesheet uses is defined', () => {
    const css = readFileSync('src/style.css', 'utf8')
    const theme = readFileSync('src/theme.ts', 'utf8')
    const used = [...css.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1])
    for (const v of new Set(used)) expect(css.includes(`${v}:`) || theme.includes(`${v}:`), v).toBe(true)
  })
  it('a long request in its title bar cannot stretch a card past its frame (REQ-056)', () => {
    const css = readFileSync('src/style.css', 'utf8')
    for (const sel of ['.card', '.card-body']) expect(css.match(new RegExp(`^\\${sel} \\{.*$`, 'm'))?.[0]).toContain('minmax(0, 1fr)')
  })
  it('a numbered repeat of a step is a duplicate', () => {
    const s = new Store()
    s.applyLine('add "Banks lend to asset holders"', 'model')
    expect(s.applyLine('add "3. Banks lend to asset holders"', 'model').error).toContain('duplicate')
  })
})
