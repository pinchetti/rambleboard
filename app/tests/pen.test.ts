import { Store } from '../src/board'
import { penStroke, shapeAt } from '../src/pen'
import type { Pt } from '../src/recognize'

function rectPts(x: number, y: number, w: number, h: number): Pt[] {
  const pts: Pt[] = []
  const j = (i: number) => Math.sin(i * 1.7) * 2
  for (let i = 0; i <= 20; i++) pts.push({ x: x + (w * i) / 20, y: y + j(i) })
  for (let i = 0; i <= 10; i++) pts.push({ x: x + w + j(i), y: y + (h * i) / 10 })
  for (let i = 0; i <= 20; i++) pts.push({ x: x + w - (w * i) / 20, y: y + h + j(i) })
  for (let i = 0; i <= 10; i++) pts.push({ x: x + j(i), y: y + h - (h * i) / 10 })
  return pts
}

function line(from: Pt, to: Pt, n = 12): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }))
}

describe('pen intake', () => {
  it('turns a drawn box into an unlabelled shape that wants a label', () => {
    const store = new Store()
    const r = penStroke(store, rectPts(100, 100, 220, 90), 5000)
    expect(r).toEqual({ ok: true, created: 'S1', labelMe: { id: 'S1', kind: 'box', at: 5000 } })
    expect(store.board.shapes[0]).toMatchObject({ id: 'S1', kind: 'box', label: '', createdBy: 'person' })
  })

  it('links two shapes when an arrow runs from one to the other', () => {
    const store = new Store()
    penStroke(store, rectPts(100, 100, 200, 90), 0)
    penStroke(store, rectPts(600, 100, 200, 90), 0)
    const r = penStroke(store, line({ x: 200, y: 145 }, { x: 700, y: 150 }), 0)
    expect(r).toEqual({ ok: true, created: 'L1' })
    expect(store.board.links).toMatchObject([{ from: 'S1', to: 'S2' }])
    expect(store.board.shapes).toHaveLength(2)
  })

  it('reports a duplicate link instead of drawing it twice', () => {
    const store = new Store()
    penStroke(store, rectPts(100, 100, 200, 90), 0)
    penStroke(store, rectPts(600, 100, 200, 90), 0)
    penStroke(store, line({ x: 200, y: 145 }, { x: 700, y: 150 }), 0)
    const r = penStroke(store, line({ x: 210, y: 140 }, { x: 690, y: 140 }), 0)
    expect(r.ok).toBe(false)
    expect(r.error).toContain('already exists')
    expect(store.board.links).toHaveLength(1)
  })

  it('keeps an arrow into empty space as freeform ink', () => {
    const store = new Store()
    penStroke(store, rectPts(100, 100, 200, 90), 0)
    const r = penStroke(store, line({ x: 200, y: 145 }, { x: 900, y: 600 }), 0)
    expect(r.ok).toBe(true)
    expect(r.labelMe).toBeUndefined()
    expect(store.board.shapes[1]).toMatchObject({ kind: 'freeform' })
    expect(store.board.links).toHaveLength(0)
  })

  it('ignores a tap', () => {
    const store = new Store()
    expect(penStroke(store, [{ x: 5, y: 5 }, { x: 6, y: 6 }], 0)).toEqual({ ok: true })
    expect(store.board.shapes).toHaveLength(0)
  })

  it('hit-tests the topmost shape, with a little slop at the edge', () => {
    const store = new Store()
    penStroke(store, rectPts(100, 100, 200, 90), 0)
    penStroke(store, rectPts(150, 120, 200, 90), 0)
    expect(shapeAt(store.board, { x: 200, y: 150 })?.id).toBe('S2')
    expect(shapeAt(store.board, { x: 96, y: 100 })?.id).toBe('S1')
    expect(shapeAt(store.board, { x: 900, y: 900 })).toBeUndefined()
  })
})
