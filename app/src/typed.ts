/**
 * Typed lines: what happens to text typed or pasted into the input box, and to lines streamed in
 * as if from the model (the demo, the stress test, pasted model lines). One stream runs at a
 * time; starting another, or stop(), ends it, so lines never land on a slide they weren't meant for.
 */
import { LineStream, type Store } from './board'
import { browserClock, type Clock, type View } from './brain'
import type { Said } from './fusion'
import { asksForCard, saidToBoard } from './commands'
import type { Actor } from './types'

export interface TypedDeps {
  store: Store
  /** Speech goes here: the Brain. */
  hear(p: Said, source: 'room' | 'presenter'): void
  /** A line typed with ">" was "said": the transcript shows it. */
  said?(text: string): void
  selected(): string | null
  view(): View
  log(msg: string): void
  clock?: Clock
}

export class TypedLines {
  private run = 0
  private cancel?: () => void
  private clock: Clock

  constructor(private deps: TypedDeps) {
    this.clock = deps.clock ?? browserClock
  }

  /**
   * One line. "> words": heard as if said out loud. Plain text with a canvas shape selected: its
   * label. Anything else: an op, or (from a person) a new item, filed under the selected heading.
   */
  line(line: string, who: Actor): void {
    const { store, log } = this.deps
    const selected = this.deps.selected()
    // "Board, …" typed, or a card asked for outright, is said to the board too (slice 15).
    if (who === 'person' && saidToBoard(line)) line = `>${line}`
    else if (who === 'person' && asksForCard(line)) line = `>Board, ${line}`
    if (line.startsWith('>')) {
      const t = this.clock.now()
      const text = line.slice(1).trim()
      this.deps.said?.(text)
      this.deps.hear({ text, start: t - 1500, end: t, typed: true }, this.deps.view() === 'canvas' ? 'presenter' : 'room')
      return
    }
    if (selected?.startsWith('S') && who === 'person' && !/^\w+\s+[#SLC]\d/i.test(line) && !line.includes('"')) {
      const r = store.applyLine(`label ${selected} "${line.replace(/"/g, "'")}"`, 'person')
      if (!r.ok) log(`refused: ${r.error}`)
      return
    }
    const r = store.applyLine(line, who, { loose: who === 'person', defaultCategory: this.selectedHeading(selected) })
    if (!r.ok) log(`refused: ${line}  (${r.error})`)
  }

  /** Several lines (typed or pasted). As the model they stream in, a line at a time. */
  lines(text: string | string[], who: Actor): void {
    const ls = (Array.isArray(text) ? text : text.split(/\r?\n/)).filter((l) => l.trim())
    if (ls.length === 1) this.line(ls[0], who)
    else if (who === 'model') this.stream(ls, 700)
    else for (const l of ls) this.line(l, 'person')
  }

  /** Stream lines in as the model, `gapMs` apart. Stops any stream already running. */
  stream(src: string[], gapMs: number, onDone?: () => void): void {
    this.stop()
    const run = this.run
    const ls = new LineStream(this.deps.store, 'model', (line, error) => this.deps.log(`refused: ${line}  (${error})`))
    let i = 0
    const next = () => {
      if (run !== this.run) return
      if (i >= src.length) {
        ls.end()
        this.cancel = undefined
        onDone?.()
        return
      }
      ls.push(src[i++] + '\n')
      this.cancel = this.clock.after(gapMs, next)
    }
    next()
  }

  /** End the stream that's running, if any. */
  stop(): void {
    this.run++
    this.cancel?.()
    this.cancel = undefined
  }

  get streaming(): boolean {
    return !!this.cancel
  }

  private selectedHeading(selected: string | null): string | undefined {
    if (!selected) return undefined
    const b = this.deps.store.board
    const key = selected.startsWith('cat:') ? selected.slice(4) : b.items.find((i) => i.id === selected)?.category
    return b.categories.find((c) => c.key === key)?.name
  }
}
