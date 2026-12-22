/**
 * Suggestion chips (slice 12): what the thinking partner proposes. A chip changes nothing on the
 * board; only accepting it (a click, or "Board, yes") asks the partner to carry it out.
 */
export interface Chip {
  id: number
  text: string
  /** Answers to choose between (slice 15); none: it is a yes or no. */
  options: string[]
}

export const MAX_CHIPS = 3

const tidy = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** The two sides of an either/or question the partner asked without spelling out the answers. */
export function optionsIn(question: string): string[] {
  const last = question.trim().replace(/\?+$/, '').split(/[.!?:;—–]\s+|\s-\s/).pop()!
  const body = last.replace(/^(?:should|shall|do|does|would|could|can|want|is|are)\s+(?:(?:it|we|i|this|that|they|you)\s+)?(?:(?:hold|be|show|like|want|have|keep|use)\s+)?/i, '')
  const sides = body.split(/,?\s+or\s+/i).map((s) => s.trim())
  if (sides.length !== 2 || sides.some((s) => !s || s.length > 60 || /^not\b/i.test(s))) return []
  return sides.map((s) => s[0].toUpperCase() + s.slice(1))
}

const NUMBERS = [/\b(?:first|one|1)\b/, /\b(?:second|two|2)\b/, /\b(?:third|three|3)\b/]

export class Chips {
  list: Chip[] = []
  private next = 1
  onChange: () => void = () => {}

  /** False if the same suggestion is already showing. The oldest goes past MAX_CHIPS. */
  add(text: string, options: string[] = optionsIn(text)): boolean {
    const t = text.trim()
    if (!t || this.list.some((c) => c.text.toLowerCase() === t.toLowerCase())) return false
    this.list.push({ id: this.next++, text: t, options: options.slice(0, 3) })
    while (this.list.length > MAX_CHIPS) this.list.shift()
    this.onChange()
    return true
  }

  private take(id?: number): Chip | undefined {
    const i = id === undefined ? this.list.length - 1 : this.list.findIndex((c) => c.id === id)
    if (i < 0) return undefined
    const [c] = this.list.splice(i, 1)
    this.onChange()
    return c
  }

  /** Take a chip with one of its answers. */
  choose(id: number, option: string): { text: string; option: string } | undefined {
    const c = this.take(id)
    return c && { text: c.text, option }
  }

  /** "the second one", "option 1", or the answer's own words: the newest chip that offers it. */
  pick(said: string): { text: string; option: string } | undefined {
    const t = tidy(said)
    const c = [...this.list].reverse().find((x) => x.options.length)
    if (!c) return undefined
    const named = c.options.filter((o) => t === tidy(o) || ` ${t} `.includes(` ${tidy(o)} `))
    if (named.length === 1) return this.choose(c.id, named[0])
    if (!/^(?:the |option |number |choose |pick |go with )*(?:first|second|third|one|two|three|1|2|3)(?: one| option)?(?: please)?$/.test(t)) return undefined
    const n = NUMBERS.findIndex((r) => r.test(t.replace(/ (?:one|option)( please)?$/, '')))
    return c.options[n] ? this.choose(c.id, c.options[n]) : undefined
  }

  /** Take a yes-or-no chip (the newest by default) to act on; its text, or undefined if there is none, or it offers a choice. */
  accept(id?: number): string | undefined {
    const c = id === undefined ? this.list[this.list.length - 1] : this.list.find((x) => x.id === id)
    if (c?.options.length) return undefined
    return this.take(id)?.text
  }

  /** Drop a chip (the newest by default). */
  dismiss(id?: number): boolean {
    return !!this.take(id)
  }

  clear(): void {
    if (!this.list.length) return
    this.list = []
    this.onChange()
  }
}
