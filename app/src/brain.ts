import { LineStream, type Store } from './board'
import { boardText } from './boardText'
import { asksForCard, classify, isYes, wantsVisual, type Instant } from './commands'
import { AFTER_MS, describe, ready, speechFor, type Said } from './fusion'
import { streamOps, streamPartner, type OpsRequest, type PartnerRequest } from './api'

/** Where the partner's reply goes (a PartnerStream in the app). */
export interface PartnerSink {
  push(chunk: string): void
  end(): void
}

/** What the Brain needs from the app for the thinking partner (slice 12). */
export interface PartnerUI {
  /** The service has a partner and it is switched on. */
  on(): boolean
  /** Proactive suggestions on pauses are switched on. */
  proactive(): boolean
  /** How many suggestion chips are showing. */
  chips(): number
  /** The whole deck as text. */
  deck(): string
  /** A sink for one reply. `pause`: only one suggestion may come through. `visual`: only a card, of this. */
  stream(pause: boolean, visual?: string): PartnerSink
  /** The words answer a suggestion that offers a choice: what was chosen (the suggestion is taken). */
  pick?(said: string): { text: string; option: string } | undefined
}

export type View = 'map' | 'list' | 'canvas'

export interface BrainUI {
  view(): View
  run(cmd: Instant): void
  card(prompt: string): void
  /** Show a suggestion of the app's own. */
  offer?(text: string): void
  log(msg: string): void
  busy(on: boolean): void
  /** The board's brand voice, sent with each model call (slice 11). */
  voice?(): string
  /** The thinking partner (slice 12). Without it, "Board, …" goes to the scribe. */
  partner?: PartnerUI
}

/** Time, as the Brain sees it. The browser clock in the app; a fake one in tests. */
export interface Clock {
  now(): number
  after(ms: number, fn: () => void): () => void
}

/** Streams the model's reply to a request. HTTP in the app; scripted replies in tests. */
export type OpsPort = (req: OpsRequest, onText: (chunk: string) => void) => Promise<void>
export type PartnerPort = (req: PartnerRequest, onText: (chunk: string) => void) => Promise<void>

export const browserClock: Clock = {
  now: () => performance.now(),
  after: (ms, fn) => {
    const t = window.setTimeout(fn, ms)
    return () => window.clearTimeout(t)
  },
}

export const ROOM_GAP_MS = 4000
/** After "Board, …" in the room: how long to wait for the rest of it (slice 15). People pause for breath. */
export const HOLD_MS = 2200
/** The same while someone can be heard talking: their phrase is still on its way. */
const HOLD_TALKING_MS = 4500
/** Words that start this soon after the last ones ended are still the same request. */
const FOLLOW_GAP_MS = 2500
const MAX_FOLLOW = 12
/** An animation was mentioned, but not to the board: how much of the talk before it is about it. */
const WANTED_MS = 60_000
export const OFFER = 'Make an animation of what you just described?'
/** Quiet needed before the partner takes a look of its own (slice 12). */
export const PAUSE_MS = 5000
/** At most one proactive look this often. */
export const PARTNER_GAP_MS = 45_000
/** Phrases heard since the last look before another is worth it. */
const PARTNER_MIN_PHRASES = 3
const KEEP_SPEECH_MS = 10 * 60 * 1000

type Job =
  | { kind: 'room' | 'presenter' | 'directed' | 'shapes'; req: Omit<OpsRequest, 'board'> }
  | { kind: 'partner'; instruction: string; visual?: string }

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
  /** "Board, …" just heard, waiting for the rest of it. */
  private held: { card: boolean; words: string[]; end: number; cancel: () => void } | null = null
  /** What an offered animation would show (OFFER). */
  private wanted = ''
  private lastRoomCall = 0
  private cancelTimer?: () => void
  private clock: Clock
  private ops: OpsPort
  private partnerPort?: PartnerPort
  /** The partner's proactive look runs in its own lane, so the scribe never waits for it. */
  private looking = false
  private lastLook = -Infinity
  private lastHeard = 0
  private heardSinceLook = 0
  /** Round-trip timings, for the status line. */
  lastCall = { firstLineMs: 0, totalMs: 0 }

  constructor(
    private store: Store,
    private ui: BrainUI,
    deps: { clock?: Clock; ops?: OpsPort; partner?: PartnerPort } = {},
  ) {
    this.clock = deps.clock ?? browserClock
    this.ops = deps.ops ?? streamOps
    this.partnerPort = deps.partner ?? (deps.ops ? undefined : streamPartner)
  }

  /** The partner is there and switched on. */
  private get partnerOn(): boolean {
    return !!this.partnerPort && !!this.ui.partner?.on()
  }

  /** A finished phrase. source: room = everyone (intake); presenter = push-to-talk or typed with ">". */
  hear(p: Said, source: 'room' | 'presenter'): void {
    const text = p.text.trim()
    if (!text) return
    this.said.push(p)
    const cutoff = this.clock.now() - KEEP_SPEECH_MS
    this.said = this.said.filter((s) => s.end > cutoff)

    // Push-to-talk "yes" with a suggestion showing accepts it. In the room, someone saying "yes"
    // is just talk: there it takes "Board, yes".
    if (source === 'presenter' && (this.ui.partner?.chips() ?? 0) > 0 && isYes(text)) return this.ui.run({ kind: 'yes' })
    // With push-to-talk, "create a card explaining…" is a request even without "Board," (slice 15).
    let h = classify(text)
    if (this.held && h.kind === 'content' && source === 'room' && p.start - this.held.end <= FOLLOW_GAP_MS && this.held.words.length < MAX_FOLLOW) {
      this.held.words.push(text)
      this.held.end = p.end
      return this.wait(HOLD_MS)
    }
    this.release()
    if (source === 'presenter' && asksForCard(text)) h = classify(`Board, ${text}`)
    // An answer to "this or that?".
    const answer = h.kind === 'directed' ? h.instruction : source === 'presenter' && h.kind === 'content' ? text : null
    const picked = answer && this.ui.partner?.pick?.(answer)
    if (picked) return this.choose(picked.text, picked.option)
    if (h.kind === 'instant') return this.ui.run(h.cmd)
    if (h.kind === 'card' || h.kind === 'directed') {
      this.held = { card: h.kind === 'card', words: [h.kind === 'card' ? h.prompt : h.instruction], end: p.end, cancel: () => {} }
      // Typed words and push-to-talk arrive whole.
      return p.typed || source === 'presenter' ? this.release() : this.wait(HOLD_MS)
    }
    // Not said to the board, so nothing is made unasked; it is offered.
    if (wantsVisual(text) && this.ui.offer) {
      this.wanted = this.said.filter((s) => s.end > p.end - WANTED_MS).map((s) => s.text.trim()).join(' ').slice(-900)
      this.ui.offer(OFFER)
    }
    this.heardSinceLook++
    this.lastHeard = this.clock.now()
    this.clock.after(PAUSE_MS, () => this.look())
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

  /** Someone is part-way through a phrase: if it follows "Board, …", wait for it. */
  talking(p: Said): void {
    if (this.held && p.start - this.held.end <= FOLLOW_GAP_MS) this.wait(HOLD_TALKING_MS)
  }

  private wait(ms: number): void {
    this.held!.cancel()
    this.held!.cancel = this.clock.after(ms, () => this.release())
  }

  /** The request is complete: act on all of it. */
  private release(): void {
    const h = this.held
    if (!h) return
    h.cancel()
    this.held = null
    const said = h.words.join(' ')
    if (h.card) this.ui.card(said)
    else this.instruct(said, wantsVisual(said) ? said : undefined)
  }

  /** An instruction, from "Board, …" or the app itself. `visual`: it asks to see this, so a card must come of it. */
  instruct(instruction: string, visual?: string): void {
    if (this.partnerOn) return this.enqueue({ kind: 'partner', instruction, visual })
    if (visual) return this.ui.card(visual)
    this.enqueue({ kind: 'directed', req: { mode: 'directed', instruction, speech: '', earlier: this.recent() } })
  }

  /** A person accepted a suggestion chip: the partner carries it out. */
  accept(suggestion: string): void {
    if (suggestion === OFFER && this.wanted) return this.instruct(`Make an animated card of what the host just described: "${this.wanted}"`, this.wanted)
    this.instruct(`The host accepted your suggestion: "${suggestion}". Do it now.`, wantsVisual(suggestion) ? suggestion : undefined)
  }

  /** A person chose one answer to a suggestion that offered several. */
  choose(question: string, option: string): void {
    this.instruct(`You asked: "${question}" The host chose: "${option}". Do that now, and only that.`, /\banimat/i.test(option) ? option : undefined)
  }

  /** The conversation for the partner: more of it than the scribe gets. */
  private conversation(): string {
    return this.said.slice(-30).map((s) => s.text).join('\n')
  }

  /** After a pause, the partner may look for structure worth suggesting (chips only). */
  private look(): void {
    const p = this.ui.partner
    const now = this.clock.now()
    if (!p || !this.partnerOn || !p.proactive() || this.looking || p.chips() > 0) return
    if (this.heardSinceLook < PARTNER_MIN_PHRASES || now - this.lastHeard < PAUSE_MS || now - this.lastLook < PARTNER_GAP_MS) return
    this.looking = true
    this.lastLook = now
    this.heardSinceLook = 0
    const sink = p.stream(true)
    const voice = this.ui.voice?.()
    this.partnerPort!({ trigger: 'pause', deck: p.deck(), earlier: this.conversation(), ...(voice ? { voice } : {}) }, (c) => sink.push(c))
      .then(() => sink.end())
      .catch((e) => this.ui.log(`partner look failed: ${(e as Error).message}`))
      .finally(() => (this.looking = false))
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
    if (job.kind === 'partner') {
      try {
        const p = this.ui.partner!
        const sink = p.stream(false, job.visual)
        const voice = this.ui.voice?.()
        const req: PartnerRequest = { trigger: 'directed', instruction: job.instruction, deck: p.deck(), earlier: this.conversation(), ...(voice ? { voice } : {}) }
        await this.partnerPort!(req, (chunk) => {
          if (!first) first = this.clock.now() - t0
          sink.push(chunk)
        })
        sink.end()
      } catch (e) {
        this.ui.log(`partner call failed: ${(e as Error).message}`)
      } finally {
        this.lastCall = { firstLineMs: Math.round(first), totalMs: Math.round(this.clock.now() - t0) }
        this.inFlight = false
        this.ui.busy(false)
        this.schedule(0)
      }
      return
    }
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
