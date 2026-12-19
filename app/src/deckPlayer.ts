/**
 * Replays a saved slide in the exported deck the way the live board drew it: each label writes
 * itself in, its box draws round it, then the line that joins it, node after node, without the
 * pauses for speech. A whole slide takes at most MAX_MS.
 *
 * Everything lives inside deckPlayer() and uses no imports, because the deck copies this
 * function's source into its own <script> (deckHtml in slides.ts). Tests call it directly.
 */

export interface ReplayStep {
  kind: 'write' | 'draw' | 'fade'
  el: Element & { style: CSSStyleDeclaration }
  at: number
  dur: number
  /** Full label, for write steps. */
  text?: string
  /** marker-end to put back when the line is finished, so the arrowhead arrives with the tip. */
  marker?: string
}

export interface DeckPlayer {
  /** The drawing order for one slide's SVG, in ms from the start. */
  schedule(root: Element): ReplayStep[]
  /** Show the slide as it looks t ms in. Infinity = finished. */
  at(steps: ReplayStep[], t: number): void
  /** When the last step ends. */
  length(steps: ReplayStep[]): number
}

export function deckPlayer(): DeckPlayer {
  const MS_PER_WORD = 110
  const WRITE_MIN = 150
  const WRITE_MAX = 650
  const DRAW = 280
  const LINE = 240
  const TICK = 200
  const FADE = 200
  const MAX_MS = 7000

  const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0)
  const writeMs = (t: string) => (t.trim() ? Math.max(WRITE_MIN, Math.min(WRITE_MAX, words(t) * MS_PER_WORD)) : 0)
  type El = ReplayStep['el']
  const all = (root: Element, sel: string) => Array.prototype.slice.call(root.querySelectorAll(sel)) as El[]

  function schedule(root: Element): ReplayStep[] {
    const steps: ReplayStep[] = []
    const done: Record<string, number> = {}
    let t = 0
    const add = (kind: ReplayStep['kind'], el: El | null | undefined, at: number, dur: number) => {
      if (!el) return
      const s: ReplayStep = { kind, el, at, dur }
      if (kind === 'write') {
        // A label with inner elements can't be written letter by letter; fade it instead.
        if (el.children.length) s.kind = 'fade'
        else s.text = el.textContent ?? ''
      }
      const m = el.getAttribute('marker-end')
      if (kind === 'draw' && m) s.marker = m
      steps.push(s)
    }
    /** When both ends of a line are drawn (or now, if a slide from an older version doesn't say). */
    const after = (a: string | null, b: string | null) => {
      if (a && b && a in done && b in done) return Math.max(done[a], done[b])
      const now = t
      t += LINE
      return now
    }

    // The map: title, categories and items, in the order they appeared on the live board.
    const nodes = all(root, '.nodes > g.node').filter((g) => !g.classList.contains('unplaced'))
    const conns = all(root, '.conns path.conn')
    const connFor: Record<string, El> = {}
    conns.forEach((c) => {
      const k = c.getAttribute('data-for')
      if (k) connFor[k] = c
    })
    let nth = 0
    for (const g of nodes) {
      const key = g.getAttribute('data-key')
      const isRoot = g.classList.contains('root')
      const label = g.querySelector('text') as El | null
      const w = writeMs(label?.textContent ?? '')
      add('write', label, t, w)
      add('draw', g.querySelector('path.shape') as El | null, t + w, DRAW)
      // Slides saved before data-* attributes: the nth line belongs to the nth node after the title.
      const conn = key ? connFor[key] : isRoot ? undefined : conns[nth]
      if (!isRoot) nth++
      add('draw', conn, t + w + DRAW, LINE)
      add('draw', g.querySelector('path.tick') as El | null, t + w + DRAW, TICK)
      if (key) done[key] = t + w + DRAW
      t += w + DRAW
    }
    for (const f of all(root, '.flows path.flow')) add('draw', f, after(f.getAttribute('data-from'), f.getAttribute('data-to')), LINE)

    // The canvas: each box draws, then its label writes in and its icon appears; each arrow
    // follows as soon as both its ends are there.
    for (const g of all(root, '.shapes > g.shape')) {
      const label = g.querySelector('text') as El | null
      const w = writeMs(label?.textContent ?? '')
      add('draw', g.querySelector('path.outline') as El | null, t, DRAW)
      add('write', label, t + DRAW, w)
      add('fade', g.querySelector('g.icon') as El | null, t + DRAW + w, FADE)
      const key = g.getAttribute('data-key')
      if (key) done[key] = t + DRAW + w
      t += DRAW + w
    }
    for (const g of all(root, '.links > g.link')) {
      const start = after(g.getAttribute('data-from'), g.getAttribute('data-to'))
      add('draw', g.querySelector('path.arrow') as El | null, start, LINE)
      add('fade', g.querySelector('path.arrowhead') as El | null, start + LINE - 60, 120)
      const label = g.querySelector('text') as El | null
      add('write', label, start + LINE, writeMs(label?.textContent ?? ''))
    }

    // Big boards play faster rather than longer.
    const total = length(steps)
    if (total > MAX_MS) {
      const k = MAX_MS / total
      for (const s of steps) {
        s.at *= k
        s.dur *= k
      }
    }
    return steps
  }

  function length(steps: ReplayStep[]): number {
    let end = 0
    for (const s of steps) end = Math.max(end, s.at + s.dur)
    return end
  }

  function at(steps: ReplayStep[], t: number): void {
    for (const s of steps) {
      const p = t >= s.at + s.dur ? 1 : t <= s.at ? 0 : (t - s.at) / s.dur
      const st = s.el.style
      if (s.kind === 'write') {
        const text = s.text ?? ''
        s.el.textContent = p >= 1 ? text : text.slice(0, Math.round(p * text.length))
      } else if (s.kind === 'fade') {
        st.opacity = p >= 1 ? '' : String(p)
      } else if (p >= 1) {
        st.visibility = ''
        st.strokeDasharray = ''
        if (s.marker) s.el.setAttribute('marker-end', s.marker)
      } else {
        // Hidden rather than a zero dash, which round caps would show as a dot.
        st.visibility = p > 0 ? 'visible' : 'hidden'
        st.strokeDasharray = `${p} 1`
        if (s.marker) s.el.removeAttribute('marker-end')
      }
    }
  }

  return { schedule, at, length }
}
