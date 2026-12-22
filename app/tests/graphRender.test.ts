// @vitest-environment jsdom
/** Slice 14 on the live map: membership and relation lines, the Graph view, the list. Spec: docs/graph.spec.md */
import { MindMapRenderer } from '../src/render'
import { ListView } from '../src/list'
import { Store } from '../src/board'

beforeAll(() => {
  ;(SVGElement.prototype as unknown as { getComputedTextLength: () => number }).getComputedTextLength = function (this: SVGElement) {
    return (this.textContent ?? '').length * 9
  }
})

function blocs(): Store {
  const s = new Store()
  for (const l of ['add "Germany" in "EU"', 'add "France" in "EU"', 'add "Canada" in "NATO"', 'add "USA" in "NATO"'])
    expect(s.applyLine(l, 'model').ok, l).toBe(true)
  return s
}

function draw(s: Store): { root: SVGSVGElement; map: MindMapRenderer } {
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  document.body.append(root)
  const map = new MindMapRenderer(root)
  map.render(s.board, true)
  return { root, map }
}
const spots = (root: SVGSVGElement) => Object.fromEntries([...root.querySelectorAll('.node')].map((g) => [g.getAttribute('data-key'), g.getAttribute('transform')]))

describe('memberships and relations on the mind map (REQ-006..REQ-008)', () => {
  it('draws a shared item once, with a dashed line to its extra heading, and moves nothing', () => {
    const s = blocs()
    const { root, map } = draw(s)
    const before = spots(root)
    s.applyLine('also #1 in "NATO"', 'model')
    map.render(s.board, true)
    expect(root.querySelectorAll('.node[data-key="#1"]')).toHaveLength(1)
    const m = root.querySelectorAll('.member')
    expect(m).toHaveLength(1)
    expect(m[0].getAttribute('data-for')).toBe('#1 cat:nato')
    expect(spots(root), 'nothing jumps').toEqual(before)
  })

  it('draws a relation as a curve with an arrow and its label, and moves nothing', () => {
    const s = blocs()
    const { root, map } = draw(s)
    const before = spots(root)
    s.applyLine('link #3 -> #1 "trades with"', 'model')
    map.render(s.board, true)
    const rel = root.querySelector('.rel[data-for="R1"]')!
    expect(rel, 'the line').not.toBeNull()
    expect(rel.getAttribute('d')).toMatch(/ [CQ] /)
    expect(rel.getAttribute('marker-end') ?? getComputedStyle(rel).getPropertyValue('marker-end')).toMatch(/rb-arrow|url/)
    expect(root.querySelector('marker#rb-arrow'), 'arrowhead defined').not.toBeNull()
    expect(root.querySelector('.rel-label[data-for="R1"] text')?.textContent).toBe('trades with')
    expect(spots(root), 'nothing jumps').toEqual(before)
  })

  it('takes the lines away when a person removes them', () => {
    const s = blocs()
    s.applyLine('also #1 in "NATO"', 'model')
    s.applyLine('link #3 -> #1 "trades with"', 'model')
    const { root, map } = draw(s)
    s.applyLine('remove R1', 'person')
    s.applyLine('remove #1 from "NATO"', 'person')
    map.render(s.board, true)
    expect(root.querySelector('.rel[data-for="R1"]')).toBeNull()
    expect(root.querySelector('.member')).toBeNull()
  })
})

describe('the Graph view on the map (REQ-009)', () => {
  it('lays the board out as a graph and still draws the relation and membership lines', () => {
    const s = blocs()
    s.applyLine('also #1 in "NATO"', 'model')
    s.applyLine('link #3 -> #1 "trades with"', 'model')
    s.applyLine('template "graph"', 'model')
    const { root } = draw(s)
    expect(root.querySelectorAll('.node')).toHaveLength(1 + 2 + 4)
    expect(root.querySelector('.rel[data-for="R1"]')).not.toBeNull()
    expect(root.querySelector('.member')).not.toBeNull()
    // Not the mind map's columns: the two EU items are not stacked at one x.
    const xy = (k: string) => (root.querySelector(`.node[data-key="${k}"]`)!.getAttribute('transform') ?? '').match(/-?[\d.]+/g)!.map(Number)
    const [ax] = xy('#1'), [bx] = xy('#2')
    expect(ax).not.toBe(bx)
  })
})

describe('the list (REQ-014)', () => {
  it('shows a shared item under each heading, ticking it once ticks it everywhere, and lists relations', () => {
    const s = blocs()
    s.applyLine('also #1 in "NATO"', 'model')
    s.applyLine('link #3 -> #1 "trades with"', 'model')
    s.applyLine('tick #1', 'model')
    const el = document.createElement('div')
    new ListView(el).render(s.board, null)
    const rows = [...el.querySelectorAll('li[data-key="#1"]')]
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.classList.contains('ticked'))).toBe(true)
    expect(rows[1].classList.contains('also')).toBe(true)
    expect(el.querySelector('li[data-key="#3"] + .rel, li[data-key="#3"] .rel')?.textContent).toContain('trades with → Germany')
  })
})
