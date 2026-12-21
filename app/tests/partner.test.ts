import { describe, expect, it } from 'vitest'
import { applyOp, emptyBoard, LineStream, shownText, SYNTH_MARK, Store } from '../src/board'
import { newDeck, type Deck } from '../src/deck'
import { deckText } from '../src/deckText'
import { DeckSession } from '../src/session'
import { parseOp } from '../src/parse'
import { PartnerStream } from '../src/partner'
import { Chips } from '../src/chips'
import { classify, isYes } from '../src/commands'
import type { Board, Slide } from '../src/types'

const shot = (id: string, title = id): Slide => ({ id, title, view: 'map', svg: '<svg/>', w: 1600, h: 900, cards: [] })

function session(deck: Deck = newDeck(emptyBoard('Ideas'))) {
  return new DeckSession(deck, { picture: (b, page) => [{ ...shot(page, b.title), page }], save: () => {} })
}

/** A deck: slide 1 with three ideas, slide 2 (open) empty. */
function twoSlides() {
  const s = session()
  for (const line of ['add "Community garden" in "Ideas"', 'add "Repair cafe" in "Ideas"', 'add "Tool library" in "Ideas"'])
    expect(s.store.applyLine(line, 'person').ok).toBe(true)
  s.add('Compare')
  return s
}

function partner(s: DeckSession, pause = false) {
  const chips: string[] = []
  const cards: string[] = []
  const logs: string[] = []
  const ps = new PartnerStream({ session: s, suggest: (t) => chips.push(t), card: (p) => cards.push(p), log: (m) => logs.push(m) }, { pause })
  const run = (...lines: string[]) => {
    ps.push(lines.join('\n') + '\n')
    ps.end()
  }
  return { ps, chips, cards, logs, run }
}

const texts = (b: Board) => b.items.map((i) => i.text)

describe('partner wire format (parse)', () => {
  it('parses the partner verbs when the partner is speaking', () => {
    const p = (l: string) => parseOp(l, { partner: true })
    expect(p('slide Pnew1 "Common themes"')).toEqual({ ok: true, op: { kind: 'newslide', title: 'Common themes', alias: 'PNEW1' } })
    expect(p('slide "Themes"')).toEqual({ ok: true, op: { kind: 'newslide', title: 'Themes', alias: undefined } })
    expect(p('copy P1#2 p1#5 to Pnew1 in "Money"')).toEqual({ ok: true, op: { kind: 'copy', refs: ['P1#2', 'P1#5'], to: 'PNEW1', category: 'Money' } })
    expect(p('copy #3')).toEqual({ ok: true, op: { kind: 'copy', refs: ['#3'], to: undefined, category: undefined } })
    expect(p('rename category "Misc" "Admin"')).toEqual({ ok: true, op: { kind: 'catrename', from: 'Misc', to: 'Admin' } })
    expect(p('insight "Most ideas need volunteers" in "Themes"')).toEqual({
      ok: true, op: { kind: 'add', text: 'Most ideas need volunteers', category: 'Themes', alias: undefined, synth: true },
    })
    expect(p('insight "Cheaper than renting" under #2')).toEqual({ ok: true, op: { kind: 'add', text: 'Cheaper than renting', alias: undefined, under: '#2', synth: true } })
    expect(p('lens P1#4 "swot"')).toEqual({ ok: true, op: { kind: 'lens', ref: 'P1#4', template: 'swot' } })
    expect(p('suggest "Looks like pros and cons. Restructure?"')).toEqual({ ok: true, op: { kind: 'suggest', text: 'Looks like pros and cons. Restructure?' } })
    expect(p('card "Bar chart of hours per idea"')).toEqual({ ok: true, op: { kind: 'askcard', prompt: 'Bar chart of hours per idea' } })
  })

  it('refuses partner verbs from the scribe (REQ-016)', () => {
    for (const l of ['slide "X"', 'copy #1', 'rename category "A" "B"', 'insight "X" in "Y"', 'lens #1 "swot"', 'suggest "X"', 'card "X"']) {
      const r = parseOp(l)
      expect(r.ok, `scribe line should be refused: ${l}`).toBe(false)
    }
  })

  it('a scribe LineStream refuses an insight line and keeps the rest', () => {
    const store = new Store()
    const errors: string[] = []
    const ls = new LineStream(store, 'model', (line) => errors.push(line))
    ls.push('insight "Made up theme" in "Themes"\nadd "Real thing" in "Ideas"\n')
    expect(texts(store.board)).toEqual(['Real thing'])
    expect(errors).toEqual(['insight "Made up theme" in "Themes"'])
  })

  it('still refuses malformed partner lines', () => {
    expect(parseOp('copy to P2', { partner: true }).ok).toBe(false)
    expect(parseOp('suggest', { partner: true }).ok).toBe(false)
    expect(parseOp('lens "swot"', { partner: true }).ok).toBe(false)
  })
})

describe('insights and heading renames on a board', () => {
  it('marks an insight as the model\'s synthesis (REQ-008)', () => {
    const r = applyOp(emptyBoard(), { kind: 'add', text: 'Volunteers are the bottleneck', category: 'Themes', synth: true }, 'model')
    expect(r.ok).toBe(true)
    const it = r.board.items[0]
    expect(it.synth).toBe(true)
    expect(shownText(it)).toBe(`${SYNTH_MARK} Volunteers are the bottleneck`)
    expect(shownText({ ...it, synth: undefined })).toBe('Volunteers are the bottleneck')
  })

  it('renames a heading and keeps its items (REQ-007)', () => {
    const s = new Store()
    s.applyLine('add "Invoices" in "Misc"', 'model')
    const r = s.apply({ kind: 'catrename', from: 'misc', to: 'Admin' }, 'model')
    expect(r.ok, r.error).toBe(true)
    expect(s.board.categories.map((c) => c.name)).toEqual(['Admin'])
    expect(s.board.items[0].category).toBe('admin')
    s.undo()
    expect(s.board.categories.map((c) => c.name)).toEqual(['Misc'])
  })

  it('refuses to rename a heading onto another one, or one that does not exist', () => {
    const s = new Store()
    s.applyLine('add "A" in "One"', 'model')
    s.applyLine('add "B" in "Two"', 'model')
    expect(s.apply({ kind: 'catrename', from: 'One', to: 'two' }, 'model').ok).toBe(false)
    expect(s.apply({ kind: 'catrename', from: 'Three', to: 'Four' }, 'model').ok).toBe(false)
  })

  it('deck ops cannot be applied to a single board', () => {
    expect(applyOp(emptyBoard(), { kind: 'newslide', title: 'X' }, 'model').ok).toBe(false)
  })
})

describe('the deck as text (REQ-004)', () => {
  it('lists every slide, marks the open one, and qualifies other slides\' items', () => {
    const s = twoSlides()
    s.store.applyLine('add "Ask the council" in "Next"', 'person')
    s.store.apply({ kind: 'add', text: 'All need volunteers', category: 'Themes', synth: true }, 'model')
    const t = deckText(s.deck, s.store.board)
    expect(t).toMatch(/Slide 1 \(P1\): Ideas/)
    expect(t).toMatch(/Slide 2 \(P2\): Compare.*\(open/)
    expect(t).toContain('P1#1 Community garden')
    expect(t).toContain('P1#3 Tool library')
    expect(t).toMatch(/\n\s+#1 Ask the council/)
    expect(t).toMatch(/#2 All need volunteers \(insight\)/)
    expect(t.indexOf('Slide 1')).toBeLessThan(t.indexOf('Slide 2'))
  })

  it('shows nesting and ticks', () => {
    const s = session()
    const a = new Map<string, string>()
    s.store.applyLine('add #new1 "Marketing" in "Growth"', 'model', { aliases: a })
    s.store.applyLine('add "Instagram" under #new1', 'model', { aliases: a })
    s.store.applyLine('tick #1', 'person')
    const t = deckText(s.deck, s.store.board)
    expect(t).toMatch(/#1 Marketing \(ticked\)/)
    expect(t).toMatch(/ {2,}#2 Instagram/)
    expect(t).toMatch(/#2 Instagram.*under #1|  #2 Instagram/)
  })

  it('stays under its size cap with a huge deck', () => {
    const s = session()
    for (let i = 0; i < 40; i++) {
      for (let k = 0; k < 30; k++) s.store.applyLine(`add "Slide ${i} idea number ${k} with some words" in "Ideas"`, 'person')
      s.add(`Slide ${i + 2}`)
    }
    const t = deckText(s.deck, s.store.board)
    expect(t.length).toBeLessThanOrEqual(16_000)
    expect(t).toMatch(/\(open/)
  })
})

describe('the partner stream', () => {
  it('compares across slides: a new slide with insights (REQ-005, REQ-008)', () => {
    const s = twoSlides()
    const { run, logs } = partner(s)
    run('slide Pnew1 "Common themes"', 'insight "All rely on shared space" in "Themes"', 'insight "Repair cafe needs skills" in "Differences"')
    expect(logs).toEqual([])
    expect(s.store.board.title).toBe('Common themes')
    expect(s.current.madeBy).toBe('model')
    expect(texts(s.store.board)).toEqual(['All rely on shared space', 'Repair cafe needs skills'])
    expect(s.store.board.items.every((i) => i.synth)).toBe(true)
    // after the open slide (P2), not at the end
    expect(s.deck.pages.map((p) => p.board?.title)).toEqual(['Ideas', 'Compare', 'Common themes'])
  })

  it('copies items from another slide onto a target slide (REQ-006)', () => {
    const s = twoSlides()
    const { run, logs } = partner(s)
    run('slide Pnew1 "Making things"', 'copy P1#2 P1#3 to Pnew1 in "Making"')
    expect(logs).toEqual([])
    expect(texts(s.store.board)).toEqual(['Repair cafe', 'Tool library'])
    expect(s.store.board.categories.map((c) => c.name)).toEqual(['Making'])
    // the source keeps its items
    expect(texts(s.deck.pages[0].board!)).toEqual(['Community garden', 'Repair cafe', 'Tool library'])
  })

  it('copy to another existing slide opens it first; default category is the source one', () => {
    const s = twoSlides()
    const { run } = partner(s)
    run('copy P1#1 to P2')
    expect(s.deck.current).toBe('P2')
    expect(texts(s.store.board)).toEqual(['Community garden'])
    expect(s.store.board.categories[0].name).toBe('Ideas')
  })

  it('a lens opens a templated slide made from the item, and links the item (REQ-009)', () => {
    const s = session()
    s.store.applyLine('add "Newsletter" in "Ideas"', 'person')
    const { run, logs } = partner(s)
    run('lens #1 "swot"', 'insight "Cheap to run" in "Strengths"')
    expect(logs).toEqual([])
    expect(s.store.board.title).toBe('Newsletter: SWOT')
    expect(s.store.board.template).toBe('swot')
    expect(texts(s.store.board)).toEqual(['Cheap to run'])
    expect(s.current.from).toBe('P1')
    expect(s.deck.pages[0].board!.items[0].link).toBe(s.deck.current)
  })

  it('a second lens on the same item does not steal the link', () => {
    const s = session()
    s.store.applyLine('add "Newsletter" in "Ideas"', 'person')
    const { run } = partner(s)
    run('lens #1 "swot"', 'lens P1#1 "proscons"')
    expect(s.store.board.title).toBe('Newsletter: Pros & cons')
    expect(s.deck.pages[0].board!.items[0].link).toBe('P2')
  })

  it('suggest only shows a chip; card asks the card path (REQ-010, REQ-013)', () => {
    const s = twoSlides()
    const before = structuredClone(s.store.board)
    const { run, chips, cards } = partner(s)
    run('suggest "Looks like pros and cons. Restructure?"', 'card "Comparison matrix of the three ideas"')
    expect(chips).toEqual(['Looks like pros and cons. Restructure?'])
    expect(cards).toEqual(['Comparison matrix of the three ideas'])
    expect(s.store.board).toEqual(before)
  })

  it('refuses remove and stale ids, and applies the rest (REQ-015)', () => {
    const s = twoSlides()
    s.open('P1')
    const { run, logs } = partner(s)
    run('remove #1', 'tick #9', 'copy P7#1', 'rename category "Ideas" "Projects"')
    expect(logs).toHaveLength(3)
    expect(texts(s.store.board)).toHaveLength(3)
    expect(s.store.board.categories[0].name).toBe('Projects')
  })

  it('in a proactive look, only one suggestion gets through (REQ-018)', () => {
    const s = twoSlides()
    const before = structuredClone(s.deck.pages.map((p) => p.id))
    const { run, chips, logs } = partner(s, true)
    run('slide "Sneaky"', 'insight "x" in "y"', 'suggest "One"', 'suggest "Two"')
    expect(chips).toEqual(['One'])
    expect(s.deck.pages.map((p) => p.id)).toEqual(before)
    expect(s.store.board.items).toEqual([])
    expect(logs).toHaveLength(3)
  })
})

describe('undoing the partner (REQ-014)', () => {
  it('undo takes out the insights, then the empty model slide, and returns', () => {
    const s = twoSlides()
    const { run } = partner(s)
    run('slide Pnew1 "Themes"', 'insight "A" in "T"', 'insight "B" in "T"')
    const made = s.deck.current
    expect(s.undo()).toBe(true)
    expect(s.undo()).toBe(true)
    expect(s.store.board.items).toEqual([])
    expect(s.deck.current).toBe(made)
    expect(s.undo()).toBe(true)
    expect(s.deck.pages.some((p) => p.id === made)).toBe(false)
    expect(s.deck.current).toBe('P2')
  })

  it('never removes a person\'s slide or a model slide with things on it', () => {
    const s = session()
    expect(s.undo()).toBe(false)
    const { run } = partner(s)
    run('slide "Themes"')
    s.store.applyLine('add "Mine" in "Ideas"', 'person')
    s.store.undo()
    s.store.applyLine('add "Kept" in "Ideas"', 'person')
    expect(s.undo()).toBe(true)
    expect(s.undo()).toBe(true) // the slide is empty again, and the model made it
    expect(s.deck.pages).toHaveLength(1)
    s.add('Person slide')
    expect(s.undo()).toBe(false)
    expect(s.deck.pages).toHaveLength(2)
  })
})

describe('suggestion chips', () => {
  it('adds, dedupes, keeps at most three, accepts and dismisses (REQ-011, REQ-012)', () => {
    const c = new Chips()
    let changes = 0
    c.onChange = () => changes++
    expect(c.add('A')).toBe(true)
    expect(c.add('A')).toBe(false)
    c.add('B')
    c.add('C')
    c.add('D')
    expect(c.list.map((x) => x.text)).toEqual(['B', 'C', 'D'])
    expect(c.accept()).toBe('D')
    expect(c.dismiss()).toBe(true)
    expect(c.list.map((x) => x.text)).toEqual(['B'])
    expect(c.accept(c.list[0].id)).toBe('B')
    expect(c.accept()).toBeUndefined()
    c.add('E')
    c.clear()
    expect(c.list).toEqual([])
    expect(changes).toBeGreaterThan(5)
  })

  it('opening a slide clears them (REQ-019) — the session tells listeners', () => {
    const s = twoSlides()
    const c = new Chips()
    s.onChange((e) => e === 'opened' && c.clear())
    c.add('A')
    s.open('P1')
    expect(c.list).toEqual([])
  })
})

describe('saying yes and no', () => {
  it('"Board, yes" and "Board, no" are instant', () => {
    expect(classify('Board, yes.')).toEqual({ kind: 'instant', cmd: { kind: 'yes' } })
    expect(classify('Board, do it')).toEqual({ kind: 'instant', cmd: { kind: 'yes' } })
    expect(classify('board go ahead')).toEqual({ kind: 'instant', cmd: { kind: 'yes' } })
    expect(classify('Board, no thanks')).toEqual({ kind: 'instant', cmd: { kind: 'no' } })
    expect(classify('Board, dismiss that')).toEqual({ kind: 'instant', cmd: { kind: 'no' } })
  })

  it('a bare yes is content to the classifier; isYes recognises it', () => {
    expect(classify('yes')).toEqual({ kind: 'content', text: 'yes' })
    expect(isYes('Yes please.')).toBe(true)
    expect(isYes('go ahead')).toBe(true)
    expect(isYes('yes the newsletter is a problem')).toBe(false)
  })
})

describe('switching between partner and scribe', () => {
  it('"Board, scribe mode" and "Board, partner mode" are instant', () => {
    for (const s of ['Board, scribe mode', 'Board, switch to scribe', 'Board, just take notes', 'board scribe mode.'])
      expect(classify(s), s).toEqual({ kind: 'instant', cmd: { kind: 'mode', mode: 'scribe' } })
    for (const s of ['Board, partner mode', 'Board, switch to partner', 'Board, thinking partner', 'Board, think with me'])
      expect(classify(s), s).toEqual({ kind: 'instant', cmd: { kind: 'mode', mode: 'partner' } })
  })

  it('"scribe" said as content is not a command', () => {
    expect(classify('the scribe mode in our app is confusing').kind).toBe('content')
  })
})
