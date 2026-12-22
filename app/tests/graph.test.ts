/** Slice 14: relations between items, items in several categories, and the Graph view. Spec: docs/graph.spec.md */
import { Store, upgradeBoard } from '../src/board'
import { boardText } from '../src/boardText'
import { deckText } from '../src/deckText'
import { listHtml } from '../src/exporter'
import { graphLayout } from '../src/graph'
import { parseOp } from '../src/parse'
import { classify } from '../src/commands'
import { TEMPLATES, templateFromWords } from '../src/templates'
import type { Board } from '../src/types'

function store(lines: string[], actor: 'model' | 'person' = 'model'): Store {
  const s = new Store()
  for (const l of lines) expect(s.applyLine(l, actor).ok, l).toBe(true)
  return s
}
const tryLine = (s: Store, line: string, actor: 'model' | 'person' = 'model') => s.applyLine(line, actor)
const item = (b: Board, id: string) => b.items.find((i) => i.id === id)!

/** #1 API, #2 Cache, #3 Database, all in Tech. */
const tech = () => store(['add "API" in "Tech"', 'add "Cache" in "Tech"', 'add "Database" in "Tech"'])

describe('relations between items (REQ-001, REQ-002)', () => {
  it('links two items with a label, and the label is optional', () => {
    const s = tech()
    const r = tryLine(s, 'link #1 -> #2 "uses"')
    expect(r.ok).toBe(true)
    expect(r.created).toBe('R1')
    expect(s.board.relations).toEqual([{ id: 'R1', from: '#1', to: '#2', label: 'uses', createdBy: 'model' }])
    expect(tryLine(s, 'link #2 to #3').ok, 'no label, "to" instead of ->').toBe(true)
    expect(s.board.relations[1]).toMatchObject({ id: 'R2', from: '#2', to: '#3', label: '' })
  })

  it('accepts aliases made earlier in the same reply', () => {
    const s = new Store()
    const aliases = new Map<string, string>()
    for (const l of ['add #new1 "Manager" in "Model"', 'add #new2 "Person" in "Model"', 'link #new1 -> #new2 "inherits from"'])
      expect(s.applyLine(l, 'model', { aliases }).ok, l).toBe(true)
    expect(s.board.relations.at(-1)).toMatchObject({ label: 'inherits from' })
  })

  it('refuses self-links, item-to-shape links, unknown items and repeats; B→A is different', () => {
    const s = tech()
    expect(tryLine(s, 'link #1 -> #1 "uses"').ok).toBe(false)
    expect(tryLine(s, 'link #1 -> #9 "uses"').ok).toBe(false)
    expect(tryLine(s, 'link #1 -> S1 "uses"').ok).toBe(false)
    expect(tryLine(s, 'link #1 -> #2 "uses"').ok).toBe(true)
    expect(tryLine(s, 'link #1 -> #2 "calls"').ok, 'already labelled').toBe(false)
    expect(tryLine(s, 'link #2 -> #1 "serves"').ok, 'the other way is new').toBe(true)
    expect(s.board.relations).toHaveLength(2)
    // An unlabelled one can be given its label later.
    expect(tryLine(s, 'link #1 -> #3').ok).toBe(true)
    expect(tryLine(s, 'link #1 -> #3 "reads"').ok).toBe(true)
    expect(s.board.relations.find((r) => r.to === '#3')?.label).toBe('reads')
    expect(s.board.relations).toHaveLength(3)
  })

  it('accepts an item named by its exact text when only one item says it', () => {
    const s = store(['add "Saudi Arabia" in "OPEC"', 'add "Germany" in "EU"'])
    expect(tryLine(s, 'link "Saudi Arabia" -> "germany" "sells oil to"').ok).toBe(true)
    expect(s.board.relations[0]).toMatchObject({ from: '#1', to: '#2', label: 'sells oil to' })
    expect(tryLine(s, 'also "Germany" in "NATO"').ok).toBe(true)
    expect(item(s.board, '#2').also).toEqual(['nato'])
    expect(tryLine(s, 'link "Norway" -> "Germany"').ok, 'no such item').toBe(false)
  })

  it('refuses a text that several items share', () => {
    const s = new Store()
    s.apply({ kind: 'add', text: 'Germany', category: 'EU' }, 'person')
    s.board.items.push({ ...s.board.items[0], id: '#9', category: 'football' })
    expect(tryLine(s, 'also "Germany" in "NATO"').ok).toBe(false)
  })

  it('keeps labels short', () => {
    const s = tech()
    expect(tryLine(s, `link #1 -> #2 "${'x'.repeat(31)}"`).ok).toBe(false)
  })

  it('is one undo step', () => {
    const s = tech()
    tryLine(s, 'link #1 -> #2 "uses"')
    s.undo()
    expect(s.board.relations).toEqual([])
  })
})

describe('items in several categories (REQ-003)', () => {
  const blocs = () => store(['add "Germany" in "EU"', 'add "France" in "EU"', 'add "Canada" in "NATO"'])

  it('adds a membership, making the heading if needed, and keeps the item where it is', () => {
    const s = blocs()
    expect(tryLine(s, 'also #1 in "NATO"').ok).toBe(true)
    expect(tryLine(s, 'also #1 in "UN"').ok).toBe(true)
    expect(item(s.board, '#1')).toMatchObject({ category: 'eu', also: ['nato', 'un'] })
    expect(s.board.categories.map((c) => c.name)).toContain('UN')
  })

  it('refuses a category the item is already in', () => {
    const s = blocs()
    expect(tryLine(s, 'also #1 in "EU"').ok, 'its own').toBe(false)
    tryLine(s, 'also #1 in "NATO"')
    expect(tryLine(s, 'also #1 in "nato"').ok, 'already a member').toBe(false)
    expect(item(s.board, '#1').also).toEqual(['nato'])
  })

  it('stops at eight categories', () => {
    const s = blocs()
    for (let i = 0; i < 7; i++) expect(tryLine(s, `also #1 in "Bloc ${i}"`).ok).toBe(true)
    expect(tryLine(s, 'also #1 in "One too many"').ok).toBe(false)
  })

  it('parses also #N in "Category" for the scribe and the partner', () => {
    expect(parseOp('also #3 in "NATO"')).toEqual({ ok: true, op: { kind: 'also', ref: '#3', category: 'NATO' } })
    expect(parseOp('also #3 in "NATO"', { partner: true }).ok).toBe(true)
    expect(parseOp('also #3 "NATO"').ok).toBe(false)
  })
})

describe('only people remove relations and memberships (REQ-004)', () => {
  it('the model is refused; a person can remove both', () => {
    const s = tech()
    tryLine(s, 'link #1 -> #2 "uses"')
    tryLine(s, 'also #1 in "Backend"')
    expect(tryLine(s, 'remove R1').ok).toBe(false)
    expect(tryLine(s, 'remove #1 from "Backend"').ok).toBe(false)
    expect(tryLine(s, 'remove R1', 'person').ok).toBe(true)
    expect(s.board.relations).toEqual([])
    expect(tryLine(s, 'link R1 -> #2').ok, 'gone ids stay refused').toBe(false)
    expect(tryLine(s, 'remove #1 from "Backend"', 'person').ok).toBe(true)
    expect(item(s.board, '#1').also ?? []).toEqual([])
    expect(item(s.board, '#1').category, 'the item itself stays').toBe('tech')
    expect(tryLine(s, 'remove #1 from "Tech"', 'person').ok, 'not from its own category: move it instead').toBe(false)
  })
})

describe('relations and memberships follow their items (REQ-005)', () => {
  it('removing an item removes its relations', () => {
    const s = tech()
    tryLine(s, 'link #1 -> #2 "uses"')
    tryLine(s, 'link #3 -> #2 "fills"')
    expect(tryLine(s, 'remove #2', 'person').ok).toBe(true)
    expect(s.board.relations).toEqual([])
    expect(s.board.gone.R1).toBeTruthy()
  })

  it('merging hands relations and memberships on, without self-links or repeats', () => {
    const s = tech()
    tryLine(s, 'link #1 -> #2 "uses"')
    tryLine(s, 'link #3 -> #2 "fills"')
    tryLine(s, 'link #3 -> #1 "feeds"')
    tryLine(s, 'also #3 in "Data"')
    expect(tryLine(s, 'merge #3 into #2').ok).toBe(true)
    // #3 -> #2 would be #2 -> #2: dropped. #3 -> #1 becomes #2 -> #1.
    expect(s.board.relations.map((r) => `${r.from}>${r.to}:${r.label}`).sort()).toEqual(['#1>#2:uses', '#2>#1:feeds'])
    expect(item(s.board, '#2').also).toEqual(['data'])
  })

  it('moving into an extra category makes it the item\'s own', () => {
    const s = store(['add "Germany" in "EU"'])
    tryLine(s, 'also #1 in "NATO"')
    tryLine(s, 'move #1 to "NATO"')
    expect(item(s.board, '#1').category).toBe('nato')
    expect(item(s.board, '#1').also ?? []).toEqual([])
  })

  it('renaming a heading keeps the memberships', () => {
    const s = store(['add "Germany" in "EU"', 'add "Canada" in "NATO"'])
    tryLine(s, 'also #1 in "NATO"')
    // The partner renames headings (slice 12); its lines arrive as this op.
    expect(s.apply({ kind: 'catrename', from: 'NATO', to: 'North Atlantic' }, 'model').ok).toBe(true)
    expect(item(s.board, '#1').also).toEqual(['north atlantic'])
  })
})

describe('the models see relations and memberships (REQ-012)', () => {
  it('in the board text the scribe gets', () => {
    const s = store(['add "Germany" in "EU"', 'add "Canada" in "NATO"', 'add "Trade deal" in "EU"'])
    tryLine(s, 'also #1 in "NATO"')
    tryLine(s, 'also #1 in "UN"')
    tryLine(s, 'link #1 -> #3 "signed"')
    const t = boardText(s.board)
    expect(t).toContain('#1 [EU; also NATO, UN] Germany')
    expect(t).toMatch(/Relations:\nR1 #1 -> #3 "signed"/)
    expect(t, 'relations are not canvas links').not.toMatch(/Links:/)
  })

  it('in the deck text the partner gets, on the open slide and on others', () => {
    const s = store(['add "Germany" in "EU"', 'add "Canada" in "NATO"'])
    tryLine(s, 'also #1 in "NATO"')
    tryLine(s, 'link #2 -> #1 "allied with"')
    const deck = { current: 'P2', pages: [{ id: 'P1', board: s.board, shots: [] }, { id: 'P2', board: s.board, shots: [] }] }
    const t = deckText(deck as never, s.board)
    expect(t).toContain('#1 Germany (also NATO)')
    expect(t).toContain('P1#1 Germany (also NATO)')
    expect(t).toContain('Relations: R1 #2 -> #1 "allied with"')
    expect(t).toContain('Relations: R1 P1#2 -> P1#1 "allied with"')
  })
})

describe('the list and the export show both (REQ-014, REQ-015)', () => {
  it('the export lists a shared item under each heading and relations under their source', () => {
    const s = store(['add "Germany" in "EU"', 'add "Canada" in "NATO"'])
    tryLine(s, 'also #1 in "NATO"')
    tryLine(s, 'link #2 -> #1 "allied with"')
    const html = listHtml(s.board)
    const nato = html.slice(html.indexOf('<h2>NATO</h2>'))
    expect(nato).toMatch(/Germany<\/span><span class="also">also<\/span>/)
    expect(html).toContain('allied with → Germany')
  })
})

describe('old boards (REQ-016)', () => {
  it('open with no relations or memberships', () => {
    const old = { title: 'Old', items: [{ id: '#1', text: 'x', category: 'a', ticked: false, notes: [], createdBy: 'model' }] }
    const b = upgradeBoard(old as never)
    expect(b.relations).toEqual([])
    expect(b.nextRelation).toBe(1)
    expect(boardText(b)).not.toContain('Relations')
  })
})

describe('canvas links are untouched (REQ-017)', () => {
  it('link S1 -> S2 still makes a canvas link, not a relation', () => {
    const s = new Store()
    for (const l of ['node "Claude" icon=model', 'node "Files" icon=folder', 'link S1 -> S2 "reads"']) expect(s.applyLine(l, 'model').ok, l).toBe(true)
    expect(s.board.links).toHaveLength(1)
    expect(s.board.relations).toEqual([])
  })
})

// ── the Graph view ─────────────────────────────────────────────────────

const width = (k: string) => (k === 'root' ? 220 : k.startsWith('cat:') ? 110 : 120)
const height = (k: string) => (k === 'root' ? 76 : k.startsWith('cat:') ? 42 : 36)

function blocsBoard(): Store {
  const s = store([
    'add "France" in "EU"', 'add "Poland" in "EU"',
    'add "USA" in "NATO"', 'add "Canada" in "NATO"',
    'add "Saudi Arabia" in "OPEC"', 'add "Nigeria" in "OPEC"',
    'add "Germany" in "EU"',
  ])
  expect(tryLine(s, 'also #7 in "NATO"').ok).toBe(true)
  expect(tryLine(s, 'link #3 -> #4 "borders"').ok).toBe(true)
  return s
}

describe('the Graph view (REQ-009..REQ-011)', () => {
  it('is a template you can pick or ask for', () => {
    expect(TEMPLATES.graph).toMatchObject({ key: 'graph', name: 'Graph', shape: 'graph' })
    expect(templateFromWords('a graph')).toBe('graph')
    expect(templateFromWords('network')).toBe('graph')
    expect(classify('Board, show this as a graph')).toEqual({ kind: 'instant', cmd: { kind: 'template', key: 'graph' } })
    expect(classify('Board, make this a network')).toEqual({ kind: 'instant', cmd: { kind: 'template', key: 'graph' } })
  })

  it('places every node: the title, the headings and the items', () => {
    const b = blocsBoard().board
    const pos = graphLayout(b, width)
    expect([...pos.keys()].sort()).toEqual(['#1', '#2', '#3', '#4', '#5', '#6', '#7', 'cat:eu', 'cat:nato', 'cat:opec', 'root'].sort())
  })

  it('is the same every time', () => {
    const b = blocsBoard().board
    expect(graphLayout(b, width)).toEqual(graphLayout(b, width))
  })

  it('keeps boxes apart', () => {
    const pos = graphLayout(blocsBoard().board, width)
    const keys = [...pos.keys()]
    for (let i = 0; i < keys.length; i++)
      for (let j = i + 1; j < keys.length; j++) {
        const a = pos.get(keys[i])!, c = pos.get(keys[j])!
        const apart = Math.abs(a.x - c.x) >= (width(keys[i]) + width(keys[j])) / 2 || Math.abs(a.y - c.y) >= (height(keys[i]) + height(keys[j])) / 2
        expect(apart, `${keys[i]} overlaps ${keys[j]}`).toBe(true)
      }
  })

  it('puts an item in two blocs between them, closer to both than to any bloc it is not in', () => {
    const pos = graphLayout(blocsBoard().board, width)
    const d = (a: string, c: string) => Math.hypot(pos.get(a)!.x - pos.get(c)!.x, pos.get(a)!.y - pos.get(c)!.y)
    expect(Math.max(d('#7', 'cat:eu'), d('#7', 'cat:nato'))).toBeLessThan(d('#7', 'cat:opec'))
    // A one-bloc member sits nearer its own heading than the others.
    expect(d('#5', 'cat:opec')).toBeLessThan(Math.min(d('#5', 'cat:eu'), d('#5', 'cat:nato')))
  })

  it('moves what is already there only a little when one item is added', () => {
    const s = blocsBoard()
    const before = graphLayout(s.board, width)
    tryLine(s, 'add "Norway" in "NATO"')
    const after = graphLayout(s.board, width, before)
    for (const [k, p] of before) {
      const q = after.get(k)!
      expect(Math.hypot(p.x - q.x, p.y - q.y), k).toBeLessThanOrEqual(120)
    }
  })

  it('lays out 80 nodes in under 60 ms', () => {
    const s = new Store()
    for (let i = 0; i < 70; i++) s.applyLine(`add "Item ${i}" in "Group ${i % 8}"`, 'model')
    graphLayout(s.board, width) // warm up
    // Best of three, so other test files running alongside don't count against it.
    let best = Infinity
    for (let r = 0; r < 3; r++) {
      const t0 = performance.now()
      graphLayout(s.board, width)
      best = Math.min(best, performance.now() - t0)
    }
    expect(best).toBeLessThan(60)
  })
})
