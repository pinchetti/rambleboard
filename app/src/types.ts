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

export type ShapeKind = 'box' | 'circle' | 'freeform'

/** Something on the drawing canvas: drawn by a person, or a node the model placed. */
export interface Shape {
  /** "S1", "S2"... never reused. */
  id: string
  kind: ShapeKind
  /** Top-left and size, in canvas units (the canvas is 1600 x 900). */
  x: number
  y: number
  w: number
  h: number
  label: string
  icon?: string
  /** Freeform strokes: an SVG path in the shape's own coordinates. */
  path?: string
  createdBy: Actor
  /** When it was drawn (ms, performance clock), for matching with speech. */
  drawnAt?: number
}

export interface Link {
  id: string
  from: string
  to: string
  label: string
  createdBy: Actor
}

/** A free-form HTML card shown in a sandbox on the canvas. */
export interface Card {
  id: string
  prompt: string
  status: 'generating' | 'ready' | 'failed'
  html: string
  error?: string
  x: number
  y: number
  w: number
  h: number
}

export interface Board {
  title: string
  categories: Category[]
  items: Item[]
  shapes: Shape[]
  links: Link[]
  cards: Card[]
  /** Ids that no longer exist, with the reason: lets us refuse stale references clearly. */
  gone: Record<string, string>
  nextId: number
  nextShape: number
  nextLink: number
  nextCard: number
}

export type NewShape = Omit<Shape, 'id' | 'createdBy' | 'label'> & { label?: string }
export type NewCard = Omit<Card, 'id'>

/** One board operation. The first group is the wire format (one per line); the rest are local. */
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
  | { kind: 'node'; text: string; icon?: string; alias?: string; near?: string }
  | { kind: 'label'; ref: string; text: string; icon?: string }
  | { kind: 'link'; from: string; to: string; label?: string }
  // Local only: drawing, moving and cards. Never parsed from model output.
  | { kind: 'shape'; shape: NewShape }
  | { kind: 'place'; ref: string; x: number; y: number; w?: number; h?: number }
  | { kind: 'card'; card: NewCard }
  | { kind: 'cardset'; ref: string; status: Card['status']; html?: string; error?: string }
