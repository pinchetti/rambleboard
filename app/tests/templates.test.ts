import { Store, upgradeBoard } from '../src/board'
import { boardText } from '../src/boardText'
import { classify } from '../src/commands'
import { overlaps } from '../src/geometry'
import { parseOp } from '../src/parse'
import { columnsLayout, gridLayout, sequenceLayout, templateFromWords, type LayoutCat } from '../src/templates'

const cat = (key: string, n: number, w = 200): LayoutCat => ({
  key,
  w: 120,
  items: Array.from({ length: n }, (_, i) => ({ id: `#${key}${i}`, w })),
})

/** Item boxes as rects (items grow right from x; 36 high). */
const box = (p: { x: number; y: number }, w = 200) => ({ x: p.x, y: p.y - 18, w, h: 36 })

describe('template layouts', () => {
  it('columns: one header per column, items stacked under it, no overlaps', () => {
    const pos = columnsLayout([cat('next', 3), cat('need from you', 2), cat('done', 1)])
    const heads = ['cat:next', 'cat:need from you', 'cat:done'].map((k) => pos.get(k)!)
    expect(heads[0].x).toBeLessThan(heads[1].x)
    expect(heads[1].x).toBeLessThan(heads[2].x)
    expect(new Set(heads.map((h) => h.y)).size).toBe(1)
    const items = [...pos.entries()].filter(([k]) => k.startsWith('#')).map(([, p]) => box(p))
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) expect(overlaps(items[i], items[j], 0)).toBe(false)
    expect(pos.get('#next1')!.y).toBeGreaterThan(pos.get('#next0')!.y)
  })

  it('columns grow to fit a long item', () => {
    const pos = columnsLayout([cat('pros', 1, 600), cat('cons', 1)])
    expect(pos.get('#cons0')!.x).toBeGreaterThanOrEqual(pos.get('#pros0')!.x + 600)
  })

  it('grid: SWOT as two by two', () => {
    const pos = gridLayout([cat('strengths', 2), cat('weaknesses', 4), cat('opportunities', 1), cat('threats', 0)])
    const s = pos.get('cat:strengths')!, w = pos.get('cat:weaknesses')!, o = pos.get('cat:opportunities')!, t = pos.get('cat:threats')!
    expect(s.y).toBe(w.y)
    expect(o.y).toBe(t.y)
    expect(o.y).toBeGreaterThan(pos.get('#weaknesses3')!.y)
    expect(s.x).toBe(o.x)
    expect(w.x).toBe(t.x)
  })

  it('sequence: items in order, wrapping after four, headers left out', () => {
    const items = Array.from({ length: 6 }, (_, i) => ({ id: `#${i + 1}`, w: 150 }))
    const pos = sequenceLayout(items)
    for (let i = 1; i < 4; i++) expect(pos.get(`#${i + 1}`)!.x).toBeGreaterThan(pos.get(`#${i}`)!.x)
    expect(pos.get('#5')!.y).toBeGreaterThan(pos.get('#4')!.y)
    expect([...pos.keys()].some((k) => k.startsWith('cat:'))).toBe(false)
  })
})

describe('template operation', () => {
  it('sets the template and adds its categories, keeping existing items', () => {
    const s = new Store()
    s.applyLine('add "Loyal clients" in "Clients"', 'model')
    expect(s.applyLine('template "swot"', 'model').ok).toBe(true)
    expect(s.board.template).toBe('swot')
    expect(s.board.categories.map((c) => c.name)).toEqual(['Clients', 'Strengths', 'Weaknesses', 'Opportunities', 'Threats'])
    expect(s.board.items).toHaveLength(1)
    s.undo()
    expect(s.board.template).toBe('mindmap')
  })

  it('refuses an unknown template', () => {
    const s = new Store()
    expect(s.applyLine('template "venn"', 'model')).toMatchObject({ ok: false, error: 'template: unknown template "venn"' })
  })

  it('parses with or without quotes', () => {
    expect(parseOp('template "proscons"')).toEqual({ ok: true, op: { kind: 'template', key: 'proscons' } })
    expect(parseOp('template SWOT')).toEqual({ ok: true, op: { kind: 'template', key: 'swot' } })
    expect(parseOp('template').ok).toBe(false)
  })

  it('old saved boards open as mind maps with no slides', () => {
    const b = upgradeBoard({ title: 'Old', items: [], categories: [] })
    expect(b.template).toBe('mindmap')
    expect(b.slides).toEqual([])
  })

  it('tells the model the template and how to file items', () => {
    const s = new Store()
    expect(boardText(s.board)).not.toContain('Template:')
    s.applyLine('template "priorities"', 'person')
    expect(boardText(s.board)).toContain('Template: Priorities (categories: Next, Need from you, Done)')
  })
})

describe('template and slide commands', () => {
  it('switches template by voice, with the wake word', () => {
    expect(classify('Board, make this a SWOT.')).toEqual({ kind: 'instant', cmd: { kind: 'template', key: 'swot' } })
    expect(classify('Board, turn it into a timeline')).toEqual({ kind: 'instant', cmd: { kind: 'template', key: 'timeline' } })
    expect(classify('Board, switch to pros and cons')).toEqual({ kind: 'instant', cmd: { kind: 'template', key: 'proscons' } })
    expect(classify('Board, use the priorities template')).toEqual({ kind: 'instant', cmd: { kind: 'template', key: 'priorities' } })
    expect(classify('Board, switch to the mind map')).toEqual({ kind: 'instant', cmd: { kind: 'template', key: 'mindmap' } })
  })

  it('keeps view switching as it was', () => {
    expect(classify('Board, switch to the list')).toEqual({ kind: 'instant', cmd: { kind: 'view', view: 'list' } })
    expect(classify('Board, show the map')).toEqual({ kind: 'instant', cmd: { kind: 'view', view: 'map' } })
  })

  it('does not take "a SWOT" from ordinary speech', () => {
    expect(classify('we did a SWOT last year').kind).toBe('content')
  })

  it('saves a slide by voice', () => {
    expect(classify('Board, save this as a slide')).toEqual({ kind: 'instant', cmd: { kind: 'slide' } })
    expect(classify('Board, new slide.')).toEqual({ kind: 'instant', cmd: { kind: 'slide' } })
  })

  it('recognises spoken template names', () => {
    expect(templateFromWords('a SWOT analysis')).toBe('swot')
    expect(templateFromWords('the roadmap')).toBe('timeline')
    expect(templateFromWords('a venn diagram')).toBeUndefined()
  })
})
