/**
 * The slide camera: pictures of a board for the sidebar and the exports. It finishes whatever is
 * still being drawn first, so a picture never catches a label half written, and it can wait for
 * the board to go still before taking one.
 */
import { snapshot } from './slides'
import type { Board, NewSlide, Slide } from './types'

/** A renderer as the camera needs it: it animates frame by frame, from a queue it can finish. */
export interface Lens {
  svg: SVGSVGElement
  frame(dt: number, now: number): void
  queue: { readonly length: number; flush(): void }
}

/** Which pictures a board gets: its map when it has labels (or nothing drawn), its drawing when it has one. */
export function shotPlan(b: Board): ('map' | 'canvas')[] {
  const drawing = b.shapes.length > 0 || b.cards.some((c) => c.status === 'ready')
  const plan: ('map' | 'canvas')[] = []
  if (b.items.length || b.categories.length || !drawing) plan.push('map')
  if (drawing) plan.push('canvas')
  return plan
}

type Snap = (svg: SVGSVGElement, view: 'map' | 'canvas', title: string, board: Board) => NewSlide

export class SlideCamera {
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private map: Lens,
    private canvas: Lens,
    private snap: Snap = snapshot,
    /** How long the board must stay still before `whenStill` pictures it. */
    readonly stillMs = 1500,
  ) {}

  /** Finish running animations and glides, so nothing is half drawn. */
  settle(): void {
    const later = performance.now() + 1000
    // A frame first: it may queue connectors (process arrows) that the flush then finishes.
    this.map.frame(250, later)
    this.map.queue.flush()
    this.canvas.queue.flush()
    this.map.frame(250, later)
    this.canvas.frame(0, later)
  }

  /** The board's pictures now, as slides of page `page`. */
  shots(board: Board, page: string): Slide[] {
    this.settle()
    return shotPlan(board).map((view) =>
      view === 'map'
        ? { ...this.snap(this.map.svg, 'map', board.title, board), id: page, page }
        : { ...this.snap(this.canvas.svg, 'canvas', `${board.title} · drawing`, board), id: `${page}d`, page },
    )
  }

  /**
   * Call `then` once the board has been still for a moment and nothing is left to draw. Calling
   * again restarts the wait.
   */
  whenStill(then: () => void): void {
    this.cancel()
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (this.map.queue.length || this.canvas.queue.length) return this.whenStill(then)
      then()
    }, this.stillMs)
  }

  cancel(): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
  }
}
