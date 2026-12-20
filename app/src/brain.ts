import { LineStream, type Store } from './board'
import { boardText } from './boardText'
import { classify, type Instant } from './commands'
import { AFTER_MS, describe, ready, speechFor, type Said } from './fusion'
import { streamOps, type OpsRequest } from './api'

export type View = 'map' | 'list' | 'canvas'

export interface BrainUI {
  view(): View
  run(cmd: Instant): void
  card(prompt: string): void
  log(msg: string): void
  busy(on: boolean): void
  /** The board's brand voice, sent with each model call (slice 11). */
  voice?(): string
}

/** Time, as the Brain sees it. The browser clock in the app; a fake one in tests. */
export interface Clock {
  now(): number
  after(ms: number, fn: () => void): () => void
}

/** Streams the model's reply to a request. HTTP in the app; scripted replies in tests. */
export type OpsPort = (req: OpsRequest, onText: (chunk: string) => void) => Promise<void>

export const browserClock: Clock = {
  now: () => performance.now(),
  after: (ms, fn) => {
    const t = window.setTimeout(fn, ms)
    return () => window.clearTimeout(t)
  },
}

export const ROOM_GAP_MS = 4000
const KEEP_SPEECH_MS = 10 * 60 * 1000

interface Job {
  req: Omit<OpsRequest, 'board'>
  kind: 'room' | 'presenter' | 'directed' | 'shapes'
}

/**
 * Decides what to do with each phrase: instant command, card, instruction or content; batches
 * room speech; matches drawings with speech; keeps one model call in flight at a time.
 */
export class Brain {
  private said: Said[] = []
  private roomPending: Said[] = []
  private handled: Said[] = []
  private shapes: { id: string; at: number; kind: string }[] = []
  private queue: Job[] = []
  private inFlight = false
  private lastRoomCall = 0
  private cancelTimer?: () => void
  private clock: Clock
  private ops: OpsPort
  /** Round-trip timings, for the status line. */
  lastCall = { firstLineMs: 0, totalMs: 0 }

  constructor(
    private store: Store,
    private ui: BrainUI,
    deps: { clock?: Clock; ops?: OpsPort } = {},
  ) {
    this.clock = deps.clock ?? browserClock
    this.ops = deps.ops ?? streamOps
  }

  /** A finished phrase. source: room = everyone (intake); presenter = push-to-talk or typed with ">". */
  hear(p: Said, source: 'room' | 'presenter'): void {
    const text = p.text.trim()
    if (!text) return
    this.said.push(p)
    const cutoff = this.clock.now() - KEEP_SPEECH_MS
    this.said = this.said.filter((s) => s.end > cutoff)

    const h = classify(text)
    if (h.kind === 'instant') return this.ui.run(h.cmd)
    if (h.kind === 'card') return this.ui.card(h.prompt)
    if (h.kind === 'directed') {
      return this.enqueue({ kind: 'directed', req: { mode: 'directed', instruction: h.instruction, speech: '', earlier: this.recent() } })
    }
    // Speech around a fresh, unlabelled drawing belongs to that drawing.
    if (this.shapes.some((s) => speechFor(s, [p]).length)) {
      this.schedule(0)
      return
    }

    if (source === 'room' && this.ui.view() !== 'canvas') {
      this.roomPending.push(p)
      this.schedule(Math.max(0, this.lastRoomCall + ROOM_GAP_MS - this.clock.now()))
    } else {
      this.enqueue({ kind: 'presenter', req: { mode: 'presenter', speech: text, earlier: this.recent() } })
    }
  }

  /** An instruction from the app itself, sent like "Board, …" speech. */
  instruct(instruction: string): void {
    this.enqueue({ kind: 'directed', req: { mode: 'directed', instruction, speech: '', earlier: this.recent() } })
  }

  /** A person drew an unlabelled shape: label it from what's said around now. */
  drew(id: string, kind: string, at: number): void {
    this.shapes.push({ id, at, kind })
    this.schedule(0)
    this.schedule(AFTER_MS + 300)
  }

  forget(id: string): void {
    this.shapes = this.shapes.filter((s) => s.id !== id)
  }

  private recent(): string {
    return this.handled.slice(-8).map((s) => s.text).join('\n')
  }

  private schedule(ms: number): void {
    this.clock.after(ms, () => this.pump())
  }

  private enqueue(job: Job): void {
    this.queue.push(job)
    this.pump()
  }

  private pump(): void {
    if (this.inFlight) return
    const now = this.clock.now()

    // 1. Shapes whose speech window is ready.
    const board = this.store.board
    this.shapes = this.shapes.filter((s) => {
      const sh = board.shapes.find((x) => x.id === s.id)
      return sh && !sh.label
    })
    const readyShapes = this.shapes.filter((s) => ready(s, this.said, now))
    if (readyShapes.length) {
      const withSpeech = readyShapes.filter((s) => !describe(s, s.kind, this.said).endsWith('nothing was said nearby'))
      this.shapes = this.shapes.filter((s) => !readyShapes.includes(s))
      if (withSpeech.length) {
        return void this.call({
          kind: 'shapes',
          req: {
            mode: 'shapes',
            shapes: withSpeech.map((s) => describe(s, s.kind, this.said)).join('\n'),
            shape_ids: withSpeech.map((s) => s.id),
            speech: '',
            earlier: this.recent(),
          },
        })
      }
    }

    // 2. Directed instructions and presenter speech, in order.
    const job = this.queue.shift()
    if (job) return void this.call(job)

    // 3. Room speech, batched.
    if (this.roomPending.length) {
      const wait = this.lastRoomCall + ROOM_GAP_MS - now
      if (wait > 0) {
        this.cancelTimer?.()
        this.cancelTimer = this.clock.after(wait, () => this.pump())
        return
      }
      const batch = this.roomPending
      this.roomPending = []
      this.lastRoomCall = now
      void this.call({ kind: 'room', req: { mode: 'room', speech: batch.map((s) => s.text).join('\n'), earlier: this.recent() } }, batch)
    }
  }

  private async call(job: Job, batch?: Said[]): Promise<void> {
    this.inFlight = true
    this.ui.busy(true)
    const t0 = this.clock.now()
    let first = 0
    const ls = new LineStream(this.store, 'model', (line, error) => {
      if (line.startsWith('# error')) this.ui.log(line.slice(2))
      else this.ui.log(`model line refused: ${line}  (${error})`)
    })
    try {
      const canvas = this.ui.view() === 'canvas' || job.kind === 'shapes'
      const voice = this.ui.voice?.()
      await this.ops({ ...job.req, board: boardText(this.store.board, { canvas }), ...(voice ? { voice } : {}) }, (chunk) => {
        if (!first) first = this.clock.now() - t0
        ls.push(chunk)
      })
      ls.end()
      if (batch) this.handled.push(...batch)
      else if (job.req.speech) this.handled.push({ text: job.req.speech, start: t0, end: t0 })
    } catch (e) {
      this.ui.log(`model call failed: ${(e as Error).message}`)
      if (batch) this.roomPending.unshift(...batch) // try again with the next batch
    } finally {
      this.lastCall = { firstLineMs: Math.round(first), totalMs: Math.round(this.clock.now() - t0) }
      this.inFlight = false
      this.ui.busy(false)
      this.schedule(0)
    }
  }
}
