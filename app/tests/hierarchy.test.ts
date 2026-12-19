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

  it('lays a tree out left to right: each level to the right of the one before, parents level with their children', () => {
    const pos = treeLayout(200, [
      { key: 'growth', w: 120, items: [
        { id: '#1', w: 150, children: [
          { id: '#2', w: 120, children: [{ id: '#3', w: 90, children: [] }] },
          { id: '#4', w: 140, children: [] },
        ] },
      ] },
      { key: 'money', w: 100, items: [{ id: '#5', w: 110, children: [] }] },
      { key: 'empty', w: 90, items: [] },
    ])
    const p = (k: string) => pos.get(k)!
    expect(p('cat:growth').x).toBeGreaterThan(100)
    expect(p('#1').x).toBeGreaterThan(p('cat:growth').x + 60)
    expect(p('#2').x).toBeGreaterThanOrEqual(p('#1').x + 150)
    expect(p('#3').x).toBeGreaterThanOrEqual(p('#2').x + 120)
    expect(p('#4').x).toBe(p('#2').x)
    // #2 has one child, so they share a row; #1 sits midway between #2 and #4.
    expect(p('#2').y).toBe(p('#3').y)
    expect(p('#1').y).toBeCloseTo((p('#2').y + p('#4').y) / 2)
    expect(p('cat:growth').y).toBe(p('#1').y)
    // Rows never collide, and empty categories still get a row.
    const ys = ['#3', '#4', '#5', 'cat:empty'].map((k) => p(k).y)
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThan(ys[i - 1])
    // Centred vertically on the title.
    const all = [...pos].filter(([k]) => k !== 'root').map(([, v]) => v.y)
    expect(Math.min(...all) + Math.max(...all)).toBeCloseTo(0)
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
