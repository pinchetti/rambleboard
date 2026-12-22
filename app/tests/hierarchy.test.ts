import { describe, expect, it } from 'vitest'
import { allInOrder, applyOp, emptyBoard, itemsInOrder, MAX_DEPTH, Store } from '../src/board'
import { boardText } from '../src/boardText'
import { parseOp } from '../src/parse'
import { templateFromWords, treeLayout, columnsLayout } from '../src/templates'
import { mindmapLayout } from '../src/layout'
import { classify } from '../src/commands'

/** Marketing #1 > Instagram #2 > Reels #3; Marketing > Newsletter #4; Money: Invoices #5. */
function sample(): Store {
  const s = new Store(emptyBoard())
  const aliases = new Map<string, string>()
  for (const line of [
    'add #new1 "Marketing" in "Growth"',
    'add #new2 "Instagram" under #new1',
    'add "Reels" under #new2',
    'add "Newsletter" under #new1',
    'add "Invoices" in "Money"',
  ]) {
    const r = s.applyLine(line, 'model', { aliases })
    expect(r.ok, `${line}: ${r.error}`).toBe(true)
  }
  return s
}

const ids = (s: Store, cat: string) => itemsInOrder(s.board, cat).map((e) => `${e.item.id}@${e.depth}`)

describe('nesting items', () => {
  it('parses add ... under and move ... under', () => {
    expect(parseOp('add "Reels" under #2')).toEqual({ ok: true, op: { kind: 'add', text: 'Reels', alias: undefined, under: '#2' } })
    expect(parseOp('add #new3 "Reels" under #new2')).toEqual({ ok: true, op: { kind: 'add', text: 'Reels', alias: '#new3', under: '#new2' } })
    expect(parseOp('move #4 under #2')).toEqual({ ok: true, op: { kind: 'nest', ref: '#4', under: '#2' } })
    expect(parseOp('move #4 under "Email"').ok).toBe(false)
    expect(parseOp('add "x" under').ok).toBe(false)
  })

  it('keeps a child in its parent\'s category and lists parents before their children', () => {
    const s = sample()
    expect(s.board.items.find((i) => i.id === '#3')).toMatchObject({ parent: '#2', category: 'growth' })
    expect(ids(s, 'growth')).toEqual(['#1@1', '#2@2', '#3@3', '#4@2'])
    expect(allInOrder(s.board).map((e) => e.item.id)).toEqual(['#1', '#2', '#3', '#4', '#5'])
  })

  it('moves a whole branch to another category, out from under its parent', () => {
    const s = sample()
    expect(s.applyLine('move #2 to "Social"', 'model').ok).toBe(true)
    const b = s.board
    expect(b.items.find((i) => i.id === '#2')).toMatchObject({ category: 'social' })
    expect(b.items.find((i) => i.id === '#2')!.parent).toBeUndefined()
    expect(b.items.find((i) => i.id === '#3')).toMatchObject({ category: 'social', parent: '#2' })
  })

  it('nests an item and its branch under another, across categories', () => {
    const s = sample()
    expect(s.applyLine('move #5 under #1', 'model').ok).toBe(true)
    expect(ids(s, 'growth')).toEqual(['#1@1', '#2@2', '#3@3', '#4@2', '#5@2'])
    expect(s.undo()).toBe(true)
    expect(s.board.items.find((i) => i.id === '#5')).toMatchObject({ category: 'money' })
    expect(s.board.items.find((i) => i.id === '#5')!.parent).toBeUndefined()
  })

  it('refuses loops and nesting under itself', () => {
    const s = sample()
    expect(s.applyLine('move #1 under #3', 'model').error).toMatch(/#3 is under #1/)
    expect(s.applyLine('move #2 under #2', 'model').error).toMatch(/same item/)
    expect(s.applyLine('merge #1 into #3', 'model').error).toMatch(/under #1/)
  })

  it(`stops at ${MAX_DEPTH} levels`, () => {
    let b = emptyBoard()
    b = applyOp(b, { kind: 'add', text: 'L1', category: 'X' }, 'person').board
    for (let d = 2; d <= MAX_DEPTH; d++) b = applyOp(b, { kind: 'add', text: `L${d}`, under: `#${d - 1}` }, 'person').board
    expect(b.items).toHaveLength(MAX_DEPTH)
    expect(applyOp(b, { kind: 'add', text: 'too deep', under: `#${MAX_DEPTH}` }, 'person').error).toMatch(/levels deep/)
    const c = applyOp(b, { kind: 'add', text: 'Other top', category: 'X' }, 'person').board
    // #1's branch is 5 levels: it can't go under anything.
    expect(applyOp(c, { kind: 'nest', ref: '#1', under: `#${MAX_DEPTH + 1}` }, 'person').error).toMatch(/deeper/)
  })

  it('removing an item lifts what was under it one level, and takes nothing else', () => {
    const s = sample()
    expect(s.applyLine('remove #2', 'person').ok).toBe(true)
    expect(s.board.items.map((i) => i.id)).toEqual(['#1', '#3', '#4', '#5'])
    expect(s.board.items.find((i) => i.id === '#3')!.parent).toBe('#1')
    expect(s.applyLine('remove #1', 'person').ok).toBe(true)
    expect(s.board.items.find((i) => i.id === '#3')!.parent).toBeUndefined()
  })

  it('merging hands the children to the item merged into', () => {
    const s = sample()
    expect(s.applyLine('merge #2 into #5', 'model').ok).toBe(true)
    expect(s.board.items.find((i) => i.id === '#3')).toMatchObject({ parent: '#5', category: 'money' })
  })

  it('shows the model what sits under what', () => {
    const t = boardText(sample().board)
    expect(t).toContain('#3 [Growth] Reels (under #2)')
    expect(t).toContain('#1 [Growth] Marketing\n')
  })
})

describe('hierarchy template', () => {
  it('is a template you can ask for by name', () => {
    expect(templateFromWords('a hierarchy')).toBe('hierarchy')
    expect(templateFromWords('an org chart')).toBe('hierarchy')
    expect(classify('Board, make this a tree')).toEqual({ kind: 'instant', cmd: { kind: 'template', key: 'hierarchy' } })
    const s = sample()
    expect(s.applyLine('template "hierarchy"', 'model').ok).toBe(true)
    expect(boardText(s.board)).toContain('Template: Hierarchy')
  })

  it('lays a tree out top to bottom like an org chart: each level below the one before, parents centred over their children', () => {
    const tree = [
      { key: 'growth', w: 120, items: [
        { id: '#1', w: 150, children: [
          { id: '#2', w: 120, children: [{ id: '#3', w: 90, children: [] }] },
          { id: '#4', w: 140, children: [] },
        ] },
      ] },
      { key: 'money', w: 100, items: [{ id: '#5', w: 110, children: [] }] },
      { key: 'empty', w: 90, items: [] },
    ]
    const pos = treeLayout(200, tree)
    const p = (k: string) => pos.get(k)!
    const w: Record<string, number> = { '#1': 150, '#2': 120, '#3': 90, '#4': 140, '#5': 110 }
    // Items are drawn from x rightwards; their middle is x + w/2. Headings and the title are centred.
    const mid = (k: string) => (k.startsWith('#') ? p(k).x + w[k] / 2 : p(k).x)
    expect(p('root')).toMatchObject({ x: 0, y: 0 })
    // The headings are one row under the title, left to right in order, centred under it.
    const cats = ['cat:growth', 'cat:money', 'cat:empty']
    for (const c of cats) expect(p(c).y, c).toBe(p('cat:growth').y)
    expect(p('cat:growth').y).toBeGreaterThan(40)
    expect(mid('cat:growth')).toBeLessThan(mid('cat:money'))
    expect(mid('cat:money')).toBeLessThan(mid('cat:empty'))
    expect(mid('cat:growth') + mid('cat:empty')).toBeCloseTo(0, 0)
    // Each level lower than its parent; one level, one row.
    expect(p('#1').y).toBeGreaterThan(p('cat:growth').y + 40)
    expect(p('#2').y).toBeGreaterThan(p('#1').y + 40)
    expect(p('#3').y).toBeGreaterThan(p('#2').y + 40)
    expect(p('#4').y).toBe(p('#2').y)
    // Parents sit over the middle of their children.
    expect(mid('#1')).toBeCloseTo((mid('#2') + mid('#4')) / 2)
    expect(mid('#2')).toBeCloseTo(mid('#3'))
    expect(mid('cat:growth')).toBeCloseTo(mid('#1'))
    // Siblings side by side never overlap (each with room for its tick).
    expect(p('#2').x + 120 + 20).toBeLessThan(p('#4').x)
    // Lines run down from parent to child.
    for (const k of ['cat:growth', '#1', '#2', '#3', '#4', '#5']) expect(p(k).link, k).toBe('down')
  })

  it('stacks four or more childless items under their parent as a list, joined by a rake', () => {
    const items = ['#1', '#2', '#3', '#4', '#5'].map((id) => ({ id, w: 100, children: [] }))
    const pos = treeLayout(200, [{ key: 'team', w: 120, items }, { key: 'pair', w: 80, items: items.slice(0, 2).map((i) => ({ ...i, id: i.id + 'b' })) }])
    const p = (k: string) => pos.get(k)!
    const xs = new Set(items.map((i) => p(i.id).x))
    expect(xs.size, 'one column').toBe(1)
    for (let i = 1; i < items.length; i++) expect(p(items[i].id).y).toBeGreaterThan(p(items[i - 1].id).y + 30)
    for (const i of items) expect(p(i.id).link).toBe('rake')
    expect(p('#1').y).toBeGreaterThan(p('cat:team').y)
    // Indented under the heading, starting inside its width.
    expect(p('#1').x).toBeGreaterThan(p('cat:team').x - 60)
    // Two children still spread side by side.
    expect(p('#1b').y).toBe(p('#2b').y)
    expect(p('#1b').link).toBe('down')
  })

  it('indents nested items in the other layouts', () => {
    const cols = columnsLayout([{ key: 'a', w: 80, items: [{ id: '#1', w: 100, depth: 1 }, { id: '#2', w: 100, depth: 2 }] }])
    expect(cols.get('#2')!.x - cols.get('#1')!.x).toBe(28)
    const mm = mindmapLayout([{ key: 'a', items: ['#1', '#2'], depths: [1, 3] }, { key: 'b', items: ['#3', '#4'], depths: [1, 2] }])
    expect(mm.get('#2')!.x - mm.get('#1')!.x).toBe(56)
    // On the left side, deeper items step further left.
    expect(mm.get('#4')!.x - mm.get('#3')!.x).toBe(-28)
  })
})
