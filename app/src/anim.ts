/**
 * The animation queue (spec section 3). Tasks play one after another, so the board draws like
 * one person at a whiteboard: word, then its box, then its line.
 *
 * Backlog rule: more than 3 s queued plays at 2x; more than 8 s finishes the oldest tasks at
 * once until it's back under 8 s. The board never falls far behind a fast talker.
 */

export const MS_PER_WORD = 400
export const DRAW_MS = 400
export const TICK_MS = 300
export const FAST_AFTER_MS = 3000
export const SNAP_AFTER_MS = 8000

export interface Task {
  duration: number
  begin?(): void
  /** p goes from 0 to 1. Always called with 1 exactly once at the end. */
  update(p: number): void
  end?(): void
}

export function speedFor(backlogMs: number): number {
  return backlogMs > FAST_AFTER_MS ? 2 : 1
}

/**
 * Letter-by-letter timing: each word takes MS_PER_WORD, spread evenly over its letters.
 * Returns the time (ms from start) at which each character becomes visible.
 */
export function revealSchedule(text: string): number[] {
  const times: number[] = []
  let word = 0
  let i = 0
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      times.push(word * MS_PER_WORD)
      i++
      continue
    }
    let j = i
    while (j < text.length && !/\s/.test(text[j])) j++
    const len = j - i
    for (let k = 0; k < len; k++) times.push(word * MS_PER_WORD + ((k + 1) * MS_PER_WORD) / len)
    word++
    i = j
  }
  return times
}

export function writeDuration(text: string): number {
  return Math.max(1, text.trim().split(/\s+/).filter(Boolean).length) * MS_PER_WORD
}

/** How many characters are visible at time ms. */
export function charsAt(schedule: number[], ms: number): number {
  let n = 0
  while (n < schedule.length && schedule[n] <= ms + 1e-6) n++
  return n
}

export class AnimQueue {
  private q: Task[] = []
  private cur: Task | null = null
  private t = 0
  /** Reduced motion: every task completes the moment it starts. */
  reduced = false

  push(...tasks: Task[]): void {
    this.q.push(...tasks)
  }

  get length(): number {
    return this.q.length + (this.cur ? 1 : 0)
  }

  /** Queued time at normal speed, in ms. */
  backlog(): number {
    let ms = this.cur ? this.cur.duration - this.t : 0
    for (const task of this.q) ms += task.duration
    return ms
  }

  private start(): boolean {
    const next = this.q.shift()
    if (!next) return false
    this.cur = next
    this.t = 0
    next.begin?.()
    return true
  }

  private finish(): void {
    const c = this.cur
    if (!c) return
    this.cur = null
    c.update(1)
    c.end?.()
  }

  /** Finish everything at once (reduced motion, undo, tests). */
  flush(): void {
    while (this.cur || this.start()) this.finish()
  }

  step(dtMs: number): void {
    while (this.backlog() > SNAP_AFTER_MS && (this.cur || this.start())) this.finish()
    if (this.reduced) {
      this.flush()
      return
    }
    let budget = dtMs * speedFor(this.backlog())
    while (budget > 0) {
      if (!this.cur && !this.start()) return
      const c = this.cur!
      const need = c.duration - this.t
      if (budget >= need) {
        budget -= need
        this.finish()
      } else {
        this.t += budget
        c.update(this.t / c.duration)
        budget = 0
      }
    }
  }
}
