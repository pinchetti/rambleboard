// @vitest-environment jsdom
/** Slice 13 on the live map: post-it headings and the Icons switch. Spec: docs/visuals.spec.md */
import { MindMapRenderer } from '../src/render'
import { Store } from '../src/board'
import { boardText } from '../src/boardText'
import { setLines } from '../src/rough'

beforeAll(() => {
  // jsdom has no text layout: about 9 px a character is enough for sizing.
  ;(SVGElement.prototype as unknown as { getComputedTextLength: () => number }).getComputedTextLength = function (this: SVGElement) {
    return (this.textContent ?? '').length * 9
  }
})
afterEach(() => setLines('hand'))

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
    const { root } = draw(swot())
    expect(root.querySelector('.node.cat .postit')).toBeNull()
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
