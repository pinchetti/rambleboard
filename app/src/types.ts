/** Who caused a change. Only people may remove things. */
export type Actor = 'person' | 'model'

export interface Item {
  /** Stable id shown to the model, e.g. "#3". Never reused. */
  id: string
  text: string
  /** Category key (lower-case name). */
  category: string
  ticked: boolean
  tickedBy?: Actor
  /** Text kept from items merged into this one. */
  notes: string[]
  createdBy: Actor
}

export interface Category {
  key: string
  name: string
}

export interface Board {
  title: string
  categories: Category[]
  items: Item[]
  /** Ids that no longer exist, with the reason: lets us refuse stale references clearly. */
  gone: Record<string, string>
  nextId: number
}

/** One board operation: the wire format is one of these per line. */
export type Op =
  | { kind: 'add'; text: string; category?: string; alias?: string }
  | { kind: 'category'; name: string }
  | { kind: 'move'; ref: string; category: string }
  | { kind: 'rename'; ref: string; text: string }
  | { kind: 'merge'; ref: string; into: string }
  | { kind: 'tick'; ref: string }
  | { kind: 'untick'; ref: string }
  | { kind: 'remove'; ref: string }
  | { kind: 'title'; text: string }
