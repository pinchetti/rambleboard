import type { LayoutShape, TemplateKey } from './templates'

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
  /** The item this one sits under (spec slice 7). Always in the same category as its parent. */
  parent?: string
  /** The slide (page id, "P4") this label opens (slice 10). */
  link?: string
  /** The model's own synthesis (slice 12): a theme, comparison or lens point, drawn marked. */
  synth?: true
  /** Other categories this item also belongs to (slice 14), never its own `category`. */
  also?: string[]
}

/** A labelled, directed relation between two items on one board (slice 14): "#1 uses #2". */
export interface Relation {
  /** "R1", "R2"... never reused. */
  id: string
  from: string
  to: string
  label: string
  createdBy: Actor
}

export interface Category {
  key: string
  name: string
  /** The slide this heading opens (slice 10). */
  link?: string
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
  /** The slide this shape opens (slice 10). */
  link?: string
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
  /** When it was asked for (ms since 1970): the seconds shown while it is made. */
  startedAt?: number
  x: number
  y: number
  w: number
  h: number
}

/** A saved view (spec slice 6): a frozen copy of the map or canvas, with the canvas's cards. */
export interface Slide {
  /** "P1", "P2"... never reused. */
  id: string
  title: string
  view: 'map' | 'canvas'
  /** Standalone SVG markup, styles inlined. */
  svg: string
  w: number
  h: number
  /** Cards that were on the canvas, in the SVG's viewBox units. */
  cards: { x: number; y: number; w: number; h: number; html: string }[]
  /** The deck page (slice 10) this picture belongs to. */
  page?: string
  /** Labels that open another slide: where they sit, as fractions of the picture. */
  links?: { x: number; y: number; w: number; h: number; page: string }[]
}

/**
 * Where a person put something on the map (slice 15). A heading: its place. An item: its near
 * edge, measured outwards from its heading; `s` is -1 when it sits on the heading's inner side.
 */
export interface Pin {
  x: number
  y: number
  s: 1 | -1
}

export interface Board {
  title: string
  /** How the map view lays items out (templates.ts). */
  template: TemplateKey
  categories: Category[]
  items: Item[]
  shapes: Shape[]
  links: Link[]
  /** Relations between items (slice 14). Canvas links stay in `links`. */
  relations: Relation[]
  cards: Card[]
  slides: Slide[]
  /** Hand placements by layout, then by ref ("#3", "cat:money"). */
  pins: Partial<Record<LayoutShape, Record<string, Pin>>>
  /** Ids that no longer exist, with the reason: lets us refuse stale references clearly. */
  gone: Record<string, string>
  nextId: number
  nextShape: number
  nextLink: number
  nextRelation: number
  nextCard: number
  nextSlide: number
}

export type NewShape = Omit<Shape, 'id' | 'createdBy' | 'label'> & { label?: string }
export type NewCard = Omit<Card, 'id'>
export type NewSlide = Omit<Slide, 'id'>

/** One board operation. The first group is the wire format (one per line); the rest are local. */
export type Op =
  | { kind: 'add'; text: string; category?: string; alias?: string; under?: string; synth?: true }
  | { kind: 'category'; name: string }
  | { kind: 'move'; ref: string; category: string }
  | { kind: 'nest'; ref: string; under: string }
  | { kind: 'rename'; ref: string; text: string }
  | { kind: 'merge'; ref: string; into: string }
  | { kind: 'tick'; ref: string }
  | { kind: 'untick'; ref: string }
  | { kind: 'remove'; ref: string }
  | { kind: 'title'; text: string }
  | { kind: 'node'; text: string; icon?: string; alias?: string; near?: string }
  | { kind: 'label'; ref: string; text: string; icon?: string }
  | { kind: 'link'; from: string; to: string; label?: string }
  | { kind: 'template'; key: string }
  /** The item belongs to this category too (slice 14). */
  | { kind: 'also'; ref: string; category: string }
  /** People only: the item stops belonging to one of its extra categories. */
  | { kind: 'leave'; ref: string; category: string }
  // The thinking partner's (slice 12). Parsed only from the partner; deck ops go through the session.
  | { kind: 'catrename'; from: string; to: string }
  | { kind: 'newslide'; title: string; alias?: string }
  | { kind: 'copy'; refs: string[]; to?: string; category?: string }
  | { kind: 'lens'; ref: string; template: string }
  | { kind: 'suggest'; text: string; options?: string[] }
  | { kind: 'askcard'; prompt: string }
  // Local only: drawing, moving and cards. Never parsed from model output.
  | { kind: 'shape'; shape: NewShape }
  | { kind: 'place'; ref: string; x: number; y: number; w?: number; h?: number }
  | { kind: 'card'; card: NewCard }
  | { kind: 'cardset'; ref: string; status: Card['status']; html?: string; error?: string }
  /** Put a heading or item somewhere on the map; null: back where the layout has it. */
  | { kind: 'pin'; ref: string; shape: LayoutShape; pin: Pin | null }
  /** Drop every placement in one layout. */
  | { kind: 'tidy'; shape: LayoutShape }
  /** File an item (with what is under it) before another, at that one's level; null: last under the heading. */
  | { kind: 'order'; ref: string; category: string; before: string | null }
  | { kind: 'catorder'; ref: string; before: string | null }
  | { kind: 'slide'; slide: NewSlide }
  | { kind: 'slidetitle'; ref: string; title: string }
  /** Point a label (#3, cat:money, S2) at another slide, or (page null) stop pointing. */
  | { kind: 'pagelink'; ref: string; page: string | null }
