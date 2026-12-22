// @vitest-environment jsdom
/** Slice 15 on the page: card edges, dragging on the map and in the list. Spec: docs/arrange.spec.md */
import { CardLayer } from '../src/cards'
import type { CanvasRenderer } from '../src/canvasRender'
import { MindMapRenderer } from '../src/render'
import { ListView } from '../src/list'
import { Store } from '../src/board'

beforeAll(() => {
  ;(SVGElement.prototype as unknown as { getComputedTextLength: () => number }).getComputedTextLength = function (this: SVGElement) {
    return (this.textContent ?? '').length * 9
  }
})
const fire = (el: EventTarget, type: string, x: number, y: number) =>
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }))

function cardLayer() {
  const s = new Store()
  const host = document.createElement('div')
  document.body.append(host)
  const layer = new CardLayer(host, { toScreen: (r: { x: number; y: number }) => ({ left: r.x / 2, top: r.y / 2, scale: 0.5 }) } as unknown as CanvasRenderer)
  layer.onPlace = (id, x, y, w, h) => void s.apply({ kind: 'place', ref: id, x, y, w, h }, 'person')
  s.subscribe((b) => layer.render(b))
  const add = (status: 'generating' | 'ready') => s.apply({ kind: 'card', card: { prompt: 'jar', status, html: 'H', x: 100, y: 100, w: 640, h: 400, startedAt: Date.now() - 7000 } }, 'person')
  return { s, host, layer, add }
}

describe('cards on the page (REQ-010, REQ-020..REQ-022)', () => {
  it('says it is drawing, with the seconds so far, from the start', () => {
    const { host, layer, add } = cardLayer()
    add('generating')
    layer.position()
    expect(host.querySelector('.card-body')!.textContent).toMatch(/drawing… 7 s/)
  })
  it('resizes from an edge and moves by the bar, one undo step each', () => {
    const { s, host, add } = cardLayer()
    add('ready')
    expect(host.querySelectorAll('.card-edge')).toHaveLength(8)
    const w = host.querySelector('.card-edge[data-edge="w"]')!
    fire(w, 'pointerdown', 50, 100)
    fire(window, 'pointermove', 30, 100)
    expect(host.classList.contains('dragging'), 'the contents let the pointer through').toBe(true)
    fire(window, 'pointerup', 30, 100)
    expect(s.board.cards[0]).toMatchObject({ x: 60, w: 680, h: 400 })
    expect(host.classList.contains('dragging')).toBe(false)
    const bar = host.querySelector('.card-bar')!
    fire(bar, 'pointerdown', 60, 60)
    fire(window, 'pointermove', 90, 80)
    fire(window, 'pointerup', 90, 80)
    expect(s.board.cards[0]).toMatchObject({ x: 120, y: 140, w: 680 })
    s.undo()
    s.undo()
    expect(s.board.cards[0]).toMatchObject({ x: 100, y: 100, w: 640 })
  })
})

function mapPage(lines: string[]) {
  const s = new Store()
  for (const l of lines) expect(s.applyLine(l, 'person').ok, l).toBe(true)
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  document.body.append(root)
  const map = new MindMapRenderer(root)
  s.subscribe((b) => map.render(b, true))
  map.render(s.board, true)
  map.frame(250, performance.now() + 5000)
  map.onArrange = (op) => {
    s.apply(op, 'person')
  }
  // One screen pixel is one map unit, wherever the camera is.
  const v = () => root.getAttribute('viewBox')!.split(' ').map(Number)
  root.getBoundingClientRect = () => ({ left: 0, top: 0, width: v()[2], height: v()[3] }) as DOMRect
  const at = (k: string) => root.querySelector(`.node[data-key="${k}"]`)!
  const xy = (k: string) => at(k).getAttribute('transform')!.match(/-?[\d.]+/g)!.map(Number)
  const drag = (k: string, dx: number, dy: number, drop = true) => {
    fire(at(k), 'pointerdown', 100, 100)
    fire(window, 'pointermove', 100 + dx, 100 + dy)
    if (drop) fire(window, 'pointerup', 100 + dx, 100 + dy)
  }
  return { s, root, map, at, xy, drag }
}
const LINES = ['add "a" in "Left"', 'add "b" in "Left"', 'add "x" in "Right"', 'add "y" in "Right"']

describe('dragging on the map (REQ-030..REQ-038)', () => {
  it('leaves an item where it is dropped in open space', () => {
    const { s, xy, drag, map } = mapPage(LINES)
    const [x, y] = xy('#1')
    drag('#1', 200, -200)
    map.frame(250, performance.now() + 5000)
    expect(s.board.pins.radial?.['#1']).toBeTruthy()
    expect(xy('#1')[0]).toBeCloseTo(x + 200, 0)
    expect(xy('#1')[1]).toBeCloseTo(y - 200, 0)
  })
  it('a heading brings its items; undo puts all of it back', () => {
    const { s, xy, drag, map } = mapPage(LINES)
    const before = [xy('cat:left'), xy('#1'), xy('#3')]
    drag('cat:left', 60, 250)
    map.frame(250, performance.now() + 5000)
    expect(xy('#1')[1]).toBeCloseTo(before[1][1] + 250, 0)
    expect(xy('#3')).toEqual(before[2])
    s.undo()
    map.frame(250, performance.now() + 9000)
    expect([xy('cat:left'), xy('#1'), xy('#3')]).toEqual(before)
  })
  it('reorders in the column, showing the place on the way', () => {
    const { s, root, drag } = mapPage(LINES)
    drag('#1', 0, 70, false)
    expect(root.querySelector('.drop-line')!.getAttribute('d')).toBeTruthy()
    fire(window, 'pointerup', 100, 170)
    expect(s.board.items.filter((i) => i.category === 'left').map((i) => i.id)).toEqual(['#2', '#1'])
    expect(root.querySelector('.drop-line')!.getAttribute('d')).toBeFalsy()
    expect(s.board.pins.radial).toBeUndefined()
  })
  it('a press only selects', () => {
    const { s, map, drag } = mapPage(LINES)
    const picked: (string | null)[] = []
    map.onSelect = (k) => picked.push(k)
    const b = s.board
    drag('#1', 1, 1)
    expect(picked).toEqual(['#1'])
    expect(s.board).toBe(b)
  })
  it('new items arriving mid-drag do not move what is held, or the view', () => {
    const { s, root, xy, drag, map } = mapPage(LINES)
    drag('#1', 200, -200, false)
    const held = xy('#1'), view = root.getAttribute('viewBox')
    for (let i = 0; i < 9; i++) s.applyLine(`add "more ${i}" in "Left"`, 'model')
    map.frame(250, performance.now() + 5000)
    expect(xy('#1')).toEqual(held)
    expect(root.getAttribute('viewBox')).toBe(view)
    fire(window, 'pointerup', 300, -100)
    expect(s.board.pins.radial?.['#1']).toBeTruthy()
  })
})

describe('dragging in the list (REQ-040, REQ-041)', () => {
  function listPage() {
    const s = new Store()
    for (const l of LINES) s.applyLine(l, 'person')
    const el = document.createElement('div')
    document.body.append(el)
    const list = new ListView(el)
    const ops: unknown[] = []
    list.onArrange = (op) => {
      ops.push(op)
      s.apply(op, 'person')
    }
    s.subscribe((b) => list.render(b, null))
    list.render(s.board, null)
    // Lay the rows out: 20px each, in document order.
    const lay = () => {
      let y = 0
      for (const sec of el.querySelectorAll('section')) {
        const top = y
        for (const r of sec.querySelectorAll<HTMLElement>('h2, li')) {
          const t = y
          r.getBoundingClientRect = () => ({ left: 0, right: 300, top: t, bottom: t + 20, width: 300, height: 20 }) as DOMRect
          y += 20
        }
        const b = y
        sec.getBoundingClientRect = () => ({ left: 0, right: 300, top, bottom: b, width: 300, height: b - top }) as DOMRect
      }
    }
    lay()
    return { s, el, list, ops }
  }
  const go = (el: Element, y0: number, y1: number) => {
    fire(el, 'pointerdown', 50, y0)
    fire(window, 'pointermove', 50, y1)
    fire(window, 'pointerup', 50, y1)
  }
  it('reorders, moves between headings, and reorders headings', () => {
    let p = listPage()
    go(p.el.querySelector('li[data-key="#2"]')!, 50, 22)
    expect(p.ops).toEqual([{ kind: 'order', ref: '#2', category: 'Left', before: '#1' }])
    p = listPage()
    go(p.el.querySelector('li[data-key="#1"]')!, 30, 102)
    expect(p.ops).toEqual([{ kind: 'order', ref: '#1', category: 'Right', before: '#4' }])
    p = listPage()
    go(p.el.querySelector('h2[data-key="cat:right"]')!, 70, 5)
    expect(p.s.board.categories.map((c) => c.key)).toEqual(['right', 'left'])
  })
  it('waits for the drop before showing changes that arrive meanwhile', () => {
    const { s, el } = listPage()
    const row = el.querySelector('li[data-key="#1"]')!
    fire(row, 'pointerdown', 50, 30)
    fire(window, 'pointermove', 50, 45)
    s.applyLine('add "late" in "Left"', 'model')
    expect(el.contains(row)).toBe(true)
    fire(window, 'pointerup', 50, 45)
    expect(el.textContent).toContain('late')
  })
})
