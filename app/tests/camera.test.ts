import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOp, emptyBoard } from '../src/board'
import { SlideCamera, shotPlan, type Lens } from '../src/camera'
import type { Board } from '../src/types'

function lens(name: string, log: string[]): Lens & { pending: number } {
  const l = {
    svg: name as unknown as SVGSVGElement,
    pending: 0,
    frame: (dt: number) => void log.push(`${name}.frame(${dt})`),
    queue: {
      get length() {
        return l.pending
      },
      flush: () => {
        log.push(`${name}.flush`)
        l.pending = 0
      },
    },
  }
  return l
}

const fakeSnap = (svg: SVGSVGElement, view: 'map' | 'canvas', title: string) => ({ title, view, svg: String(svg), w: 1600, h: 900, cards: [] })

const withItem = (b: Board) => applyOp(b, { kind: 'add', text: 'Plan', category: 'Work' }, 'person').board
const withShape = (b: Board) => ({ ...b, shapes: [{ id: 'S1', kind: 'box', x: 0, y: 0, w: 10, h: 10 }] as unknown as Board['shapes'] })

describe('which pictures a slide gets', () => {
  it('an empty board: its map', () => expect(shotPlan(emptyBoard())).toEqual(['map']))
  it('labels only: its map', () => expect(shotPlan(withItem(emptyBoard()))).toEqual(['map']))
  it('a drawing only: just the drawing', () => expect(shotPlan(withShape(emptyBoard()))).toEqual(['canvas']))
  it('both: map then drawing', () => expect(shotPlan(withShape(withItem(emptyBoard())))).toEqual(['map', 'canvas']))
  it('a card still being made is not a drawing', () => {
    const b = { ...emptyBoard(), cards: [{ id: 'C1', status: 'making' }] } as unknown as Board
    expect(shotPlan(b)).toEqual(['map'])
  })
})

describe('the slide camera', () => {
  let log: string[]
  beforeEach(() => {
    log = []
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('finishes drawing before it takes the pictures, tagged with the page', () => {
    const cam = new SlideCamera(lens('map', log), lens('canvas', log), (svg, view, title) => {
      log.push(`snap ${view}`)
      return fakeSnap(svg, view, title)
    })
    const shots = cam.shots(withShape(withItem(emptyBoard('Shop'))), 'P4')
    expect(log).toEqual(['map.frame(250)', 'map.flush', 'canvas.flush', 'map.frame(250)', 'canvas.frame(0)', 'snap map', 'snap canvas'])
    expect(shots.map((s) => [s.id, s.page, s.title, s.view])).toEqual([
      ['P4', 'P4', 'Shop', 'map'],
      ['P4d', 'P4', 'Shop · drawing', 'canvas'],
    ])
  })

  it('waits until the board is still, and restarts the wait on each change', () => {
    const cam = new SlideCamera(lens('map', log), lens('canvas', log), fakeSnap, 1500)
    const then = vi.fn()
    cam.whenStill(then)
    vi.advanceTimersByTime(1000)
    cam.whenStill(then)
    vi.advanceTimersByTime(1000)
    expect(then).not.toHaveBeenCalled()
    vi.advanceTimersByTime(500)
    expect(then).toHaveBeenCalledTimes(1)
  })

  it('keeps waiting while something is still being drawn', () => {
    const map = lens('map', log)
    const cam = new SlideCamera(map, lens('canvas', log), fakeSnap, 1500)
    const then = vi.fn()
    map.pending = 2
    cam.whenStill(then)
    vi.advanceTimersByTime(3000)
    expect(then).not.toHaveBeenCalled()
    map.pending = 0
    vi.advanceTimersByTime(1500)
    expect(then).toHaveBeenCalledTimes(1)
  })

  it('can be called off', () => {
    const cam = new SlideCamera(lens('map', log), lens('canvas', log), fakeSnap, 1500)
    const then = vi.fn()
    cam.whenStill(then)
    cam.cancel()
    vi.advanceTimersByTime(5000)
    expect(then).not.toHaveBeenCalled()
  })
})
