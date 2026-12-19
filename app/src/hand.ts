/**
 * The hand at the whiteboard (spec section 3): writes a label letter by letter at MS_PER_WORD a
 * word, draws a line or outline in DRAW_MS, fades things in. Both views build their animations
 * from these tasks, so the timings live in one place.
 */
import { DRAW_MS, charsAt, revealSchedule, writeDuration, type Task } from './anim'

const NS = 'http://www.w3.org/2000/svg'

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  return el
}

/** Anything with a stroke the hand can draw: an SVG path in the app, a plain object in tests. */
export interface Strokable {
  style: { visibility: string; strokeDasharray: string }
}

/** Anything the hand can write into. */
export interface Writable {
  textContent: string | null
}

/** Not drawn yet. Hidden rather than a zero dash, which round caps would show as a dot. */
export function undrawn(el: Strokable): void {
  el.style.visibility = 'hidden'
  el.style.strokeDasharray = '0 1'
}

export function drawn(el: Strokable): void {
  el.style.visibility = 'visible'
  el.style.strokeDasharray = ''
}

/** Drawn up to fraction p of its length (paths carry pathLength="1"). */
export function drawnTo(el: Strokable, p: number): void {
  if (p >= 1) drawn(el)
  else if (p > 0) {
    el.style.visibility = 'visible'
    el.style.strokeDasharray = `${p} 1`
  }
}

/** Write `label` into `el`, letter by letter. `begin` runs first (e.g. to show and size the node). */
export function writeTask(el: Writable, label: string, begin?: () => void): Task {
  const sched = revealSchedule(label)
  const duration = writeDuration(label)
  return {
    duration,
    begin: () => {
      begin?.()
      el.textContent = ''
    },
    update: (p) => {
      el.textContent = label.slice(0, charsAt(sched, p * duration))
    },
  }
}

/**
 * Draw a stroke. `get` is read at play time, so the element may be created or replaced after the
 * task is queued. `progress` sees every step (e.g. to move an arrow head along).
 */
export function drawTask(
  get: () => Strokable | undefined,
  opts: { duration?: number; begin?: () => void; progress?: (p: number) => void; end?: () => void } = {},
): Task {
  return {
    duration: opts.duration ?? DRAW_MS,
    begin: () => {
      opts.begin?.()
      const el = get()
      if (el) undrawn(el)
    },
    update: (p) => {
      const el = get()
      if (el) drawnTo(el, p)
      opts.progress?.(p)
    },
    end: opts.end,
  }
}

/** Fade something in. */
export function fadeTask(el: { style: { opacity: string } }, duration: number): Task {
  return { duration, update: (p) => (el.style.opacity = String(p)) }
}

/** A label that opens another slide (slice 10): underlined here, a link in the exported deck. */
export function markLink(g: SVGGElement, page: string | undefined): void {
  g.classList.toggle('linked', !!page)
  if (page) g.setAttribute('data-link', page)
  else g.removeAttribute('data-link')
}
