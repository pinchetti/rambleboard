/**
 * Suggestion chips (slice 12): what the thinking partner proposes. A chip changes nothing on the
 * board; only accepting it (a click, or "Board, yes") asks the partner to carry it out.
 */
export interface Chip {
  id: number
  text: string
}

export const MAX_CHIPS = 3

export class Chips {
  list: Chip[] = []
  private next = 1
  onChange: () => void = () => {}

  /** False if the same suggestion is already showing. The oldest goes past MAX_CHIPS. */
  add(text: string): boolean {
    const t = text.trim()
    if (!t || this.list.some((c) => c.text.toLowerCase() === t.toLowerCase())) return false
    this.list.push({ id: this.next++, text: t })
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

  /** Take a chip (the newest by default) to act on; its text, or undefined if there is none. */
  accept(id?: number): string | undefined {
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
