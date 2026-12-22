// @vitest-environment jsdom
/** Slice 13 on the live map: post-it headings and the Icons switch. Spec: docs/visuals.spec.md */
import { MindMapRenderer } from '../src/render'
import { Store } from '../src/board'
import { boardText } from '../src/boardText'
import { setHeadings, setLines } from '../src/rough'

beforeAll(() => {
  // jsdom has no text layout: about 9 px a character is enough for sizing.
  ;(SVGElement.prototype as unknown as { getComputedTextLength: () => number }).getComputedTextLength = function (this: SVGElement) {
    return (this.textContent ?? '').length * 9
  }
})
afterEach(() => {
  setLines('hand')
  setHeadings('plain')
})

function swot(): Store {
  const s = new Store()
  for (const line of [
    'template "swot"',
    'add "happy path" in "Strengths"',
    'add "sad path" in "Weaknesses"',
    'add "email the clients" in "Opportunities"',
    'add "cost" in "Threats"',
  ])
    expect(s.applyLine(line, 'model').ok, line).toBe(true)
  return s
}

function draw(store: Store): { root: SVGSVGElement; map: MindMapRenderer } {
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  document.body.append(root)
  const map = new MindMapRenderer(root)
  map.render(store.board, true)
  return { root, map }
}

describe('post-it headings on the map (REQ-001..REQ-003)', () => {
  it('draws each SWOT heading as a note, four colours, with a curl and a tilt', () => {
    setHeadings('postit')
    const { root } = draw(swot())
    const notes = [...root.querySelectorAll('.node.cat')]
    expect(notes).toHaveLength(4)
    const colours = new Set(notes.map((g) => g.querySelector('.postit')?.getAttribute('fill')))
    expect(colours.size, 'four different notes').toBe(4)
    for (const g of notes) {
      expect(g.querySelector('.curl'), 'curled corner').not.toBeNull()
      expect(g.querySelector('.postit')?.getAttribute('transform')).toMatch(/^rotate\(/)
    }
  })

  it('in the circuit look draws headings as frames, not notes', () => {
    setLines('circuit')
    setHeadings('postit')
    const { root } = draw(swot())
    expect(root.querySelector('.node.cat .postit')).toBeNull()
  })

  it('draws plain boxes where the style asks for nothing (REQ-017)', () => {
    const { root } = draw(swot())
    expect(root.querySelector('.node.cat .postit, .node.cat .hl, .node.cat.bubble')).toBeNull()
  })

  it('rings headings in highlighter, four colours, in Leather (REQ-018)', () => {
    setHeadings('highlight')
    const { root } = draw(swot())
    const rings = [...root.querySelectorAll('.node.cat .hl')]
    expect(rings).toHaveLength(4)
    expect(new Set(rings.map((r) => r.getAttribute('stroke'))).size).toBe(4)
    expect(root.querySelector('.node.cat .postit')).toBeNull()
  })

  it('puts headings in speech bubbles in Rambleboard (REQ-019)', () => {
    setHeadings('bubble')
    const { root } = draw(swot())
    const cats = [...root.querySelectorAll('.node.cat')]
    expect(cats.every((g) => g.classList.contains('bubble'))).toBe(true)
    expect(cats[0].querySelector('.shape')?.getAttribute('d')).toMatch(/ Q | C /)
  })

  it('points every bubble\'s tail at the title, wherever the heading sits (REQ-019)', () => {
    setHeadings('bubble')
    const { root } = draw(swot())
    const at = (g: Element) => (g.getAttribute('transform') ?? '').match(/-?[\d.]+/g)!.map(Number)
    const [tx, ty] = at(root.querySelector('.node.root')!)
    for (const g of root.querySelectorAll('.node.cat')) {
      const [x, y] = at(g)
      const p = [...g.querySelector('.shape')!.getAttribute('d')!.replace(/A [\d.]+ [\d.]+ 0 0 [01] /g, 'L ').matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [+m[1], +m[2]])
      // The tip is the point furthest from the box's centre line.
      const tip = p.reduce((a, b) => (Math.abs(b[1]) > Math.abs(a[1]) ? b : a))
      const key = g.getAttribute('data-key')
      expect(Math.sign(tip[1]), `${key}: tail towards the title, vertically`).toBe(Math.sign(ty - y) || 1)
      expect(Math.sign(tip[0]), `${key}: tail towards the title, across`).toBe(Math.sign(tx - x) || 1)
    }
  })

  it('underlines headings in Chalkboard instead of boxing them (REQ-023)', () => {
    setHeadings('underline')
    const { root } = draw(swot())
    for (const g of root.querySelectorAll('.node.cat')) {
      expect(g.classList.contains('underline')).toBe(true)
      const d = g.querySelector('.shape')!.getAttribute('d')!
      expect(d, 'an open line, not a closed box').not.toMatch(/Z\s*$/)
      const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => +m[2])
      expect(Math.min(...ys), 'under the word').toBeGreaterThan(7)
    }
  })

  it('defines the via pad the circuit look puts on connectors', () => {
    const { root } = draw(swot())
    expect(root.querySelector('marker#rb-via')).not.toBeNull()
  })
})

describe('the Icons switch on the map (REQ-012, REQ-013)', () => {
  it('shows icons while on and words while off, and never changes the board', () => {
    const store = swot()
    const before = JSON.stringify(store.board)
    const { root, map } = draw(store)
    const texts = () => [...root.querySelectorAll('.node.item .label')].map((t) => t.textContent)
    expect(texts()).toContain('happy path')
    map.setIcons(true)
    map.render(store.board, true)
    expect(texts()).toContain('😊')
    expect(texts()).toContain('😠')
    expect([...root.querySelectorAll('.node.cat .label')].map((t) => t.textContent)).toContain('💪 Strengths')
    map.setIcons(false)
    map.render(store.board, true)
    expect(texts()).toContain('happy path')
    expect(JSON.stringify(store.board), 'board untouched').toBe(before)
    // Undo still takes back the last real change, not the switch.
    store.undo()
    expect(store.board.items.map((i) => i.text)).not.toContain('cost')
    expect(store.board.items).toHaveLength(3)
    expect(boardText(store.board), 'the model still reads words').toContain('happy path')
  })
})
