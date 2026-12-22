/**
 * The thinking partner's reply, applied line by line (slice 12). Board ops go to the open slide
 * through the Store (validated, undoable, never a remove); deck ops (slide, copy, lens) go
 * through the deck session; suggestions become chips; card asks for a sandboxed card. In a
 * proactive look (`pause`) only one suggestion gets through: the board never moves unasked.
 */
import type { Aliases } from './board'
import { parseOp } from './parse'
import type { DeckSession } from './session'
import { isTemplate, TEMPLATES } from './templates'
import type { Item } from './types'

export interface PartnerDeps {
  session: DeckSession
  suggest(text: string, options?: string[]): void
  card(prompt: string): void
  log(msg: string): void
}

type Found = { ok: true; page: string; item: Item; cat: string } | { ok: false; error: string }

export class PartnerStream {
  private buf = ''
  private aliases = new Map<string, Aliases>()
  private slideAliases = new Map<string, string>()
  private suggested = false
  private carded = false
  readonly errors: { line: string; error: string }[] = []

  constructor(
    private deps: PartnerDeps,
    /** visual: what the host asked to see. The reply is then a card and nothing else. */
    private opts: { pause?: boolean; visual?: string } = {},
  ) {}

  push(chunk: string): void {
    this.buf += chunk
    let nl: number
    while ((nl = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, nl)
      this.buf = this.buf.slice(nl + 1)
      this.line(line)
    }
  }

  end(): void {
    if (this.buf.trim()) this.line(this.buf)
    this.buf = ''
    // Asked for an animation and none came: make it from the host's own words.
    if (this.opts.visual && !this.carded) this.deps.card(this.opts.visual)
    this.carded = true
  }

  private get session(): DeckSession {
    return this.deps.session
  }

  private refuse(line: string, error: string): void {
    this.errors.push({ line, error })
    this.deps.log(`partner line refused: ${line}  (${error})`)
  }

  private aliasesOf(page: string): Aliases {
    let a = this.aliases.get(page)
    if (!a) this.aliases.set(page, (a = new Map()))
    return a
  }

  /** P2 or an alias made in this reply (Pnew1), if that slide has a board. */
  private slide(ref: string): string | undefined {
    const id = this.slideAliases.get(ref.toUpperCase()) ?? ref.toUpperCase()
    return this.session.boardOf(id) ? id : undefined
  }

  /** An item anywhere in the deck: #3 / #new1 on the open slide, P1#3 on slide P1. */
  private find(ref: string): Found {
    const at = ref.indexOf('#')
    const page = at > 0 ? this.slide(ref.slice(0, at)) : this.session.deck.current
    if (!page) return { ok: false, error: `no slide ${ref.slice(0, at)}` }
    const board = this.session.boardOf(page)!
    let id = ref.slice(at).toLowerCase()
    if (/^#new\d+$/.test(id)) {
      const real = this.aliasesOf(page).get(id)
      if (!real) return { ok: false, error: `unknown alias ${id}` }
      id = real
    }
    const item = board.items.find((i) => i.id === id)
    if (!item) return { ok: false, error: board.gone[id] ? `stale: ${ref} ${board.gone[id]}` : `no such item ${ref}` }
    const cat = board.categories.find((c) => c.key === item.category)?.name ?? item.category
    return { ok: true, page, item, cat }
  }

  private line(raw: string): void {
    const line = raw.trim()
    if (!line) return
    if (line.startsWith('# error')) return this.deps.log(line.slice(2))
    const p = parseOp(line, { partner: true })
    if (!p.ok) return this.refuse(line, p.error)
    const op = p.op
    if (this.opts.pause) {
      if (op.kind !== 'suggest') return this.refuse(line, 'a look on a pause may only suggest')
      if (this.suggested) return this.refuse(line, 'one suggestion at a time')
    }
    // They asked to see something: a script of it, written out as items, is not that.
    if (this.opts.visual && (op.kind !== 'askcard' || this.carded)) return
    const s = this.session
    switch (op.kind) {
      case 'suggest':
        this.suggested = true
        return op.options ? this.deps.suggest(op.text, op.options) : this.deps.suggest(op.text)
      case 'askcard':
        this.carded = true
        return this.deps.card(op.prompt)
      case 'newslide': {
        if (op.alias && this.slideAliases.has(op.alias)) return this.refuse(line, `alias ${op.alias} already used`)
        const page = s.addFromModel(op.title)
        if (op.alias) this.slideAliases.set(op.alias, page.id)
        return
      }
      case 'copy': {
        const to = op.to ? this.slide(op.to) : s.deck.current
        if (!to) return this.refuse(line, `no slide ${op.to}`)
        const found: Extract<Found, { ok: true }>[] = []
        for (const ref of op.refs) {
          const f = this.find(ref)
          if (f.ok) found.push(f)
          else this.refuse(line, f.error)
        }
        if (!found.length) return
        if (to !== s.deck.current) s.open(to)
        for (const f of found) {
          const r = s.store.apply({ kind: 'add', text: f.item.text, category: op.category ?? f.cat, ...(f.item.synth ? { synth: true as const } : {}) }, 'model')
          if (!r.ok) this.refuse(line, r.error ?? 'could not copy')
        }
        return
      }
      case 'lens': {
        if (!isTemplate(op.template) || op.template === 'mindmap') return this.refuse(line, `lens: unknown template "${op.template}"`)
        const f = this.find(op.ref)
        if (!f.ok) return this.refuse(line, f.error)
        const onOpen = f.page === s.deck.current
        s.addFromModel(`${f.item.text}: ${TEMPLATES[op.template].name}`, {
          template: op.template,
          from: f.page,
          ...(onOpen && !f.item.link ? { link: f.item.id } : {}),
        })
        return
      }
      default: {
        const r = s.store.apply(op, 'model', this.aliasesOf(s.deck.current))
        if (!r.ok) this.refuse(line, r.error ?? 'refused')
      }
    }
  }
}
