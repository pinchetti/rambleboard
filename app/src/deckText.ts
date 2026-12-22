/**
 * The whole deck as the thinking partner sees it (slice 12): every slide in order, with its
 * headings, items (nested, ticked, insights marked) and canvas labels. Items on the open slide
 * are #3; on other slides they carry their slide, P1#3, so one reply can reach across slides.
 */
import { itemsInOrder } from './board'
import { TEMPLATES } from './templates'
import type { Deck } from './deck'
import type { Board } from './types'

export const DECK_TEXT_MAX = 16_000

function slideBody(b: Board, prefix: string): string[] {
  const out: string[] = []
  const t = TEMPLATES[b.template] ?? TEMPLATES.mindmap
  if (t.key !== 'mindmap') out.push(`  Template: ${t.name}. ${t.hint}`)
  const listed = new Set<string>()
  for (const c of b.categories) {
    out.push(`  [${c.name}]`)
    for (const { item: i, depth } of itemsInOrder(b, c.key)) {
      listed.add(i.id)
      const also = i.also?.length ? ` (also ${i.also.map((k) => b.categories.find((c) => c.key === k)?.name ?? k).join(', ')})` : ''
      const marks = `${also}${i.synth ? ' (insight)' : ''}${i.ticked ? ' (ticked)' : ''}`
      out.push(`${'  '.repeat(depth + 1)}${prefix}${i.id} ${i.text}${marks}`)
    }
  }
  for (const i of b.items) if (!listed.has(i.id)) out.push(`    ${prefix}${i.id} ${i.text}`)
  if (!b.items.length && !b.categories.length) out.push('  (no items)')
  if (b.relations?.length)
    out.push(`  Relations: ${b.relations.map((r) => `${r.id} ${prefix}${r.from} -> ${prefix}${r.to}${r.label ? ` "${r.label}"` : ''}`).join(', ')}`)
  const named = b.shapes.filter((s) => s.label)
  if (named.length) out.push(`  Canvas: ${named.map((s) => `${prefix ? prefix : ''}${s.id} "${s.label}"`).join(', ')}`)
  if (b.cards.length) out.push(`  Cards: ${b.cards.map((c) => `"${c.prompt.slice(0, 60)}"`).join(', ')}`)
  return out
}

export function deckText(deck: Deck, open: Board, max = DECK_TEXT_MAX): string {
  const openAt = deck.pages.findIndex((p) => p.id === deck.current)
  const blocks = deck.pages.map((p, i) => {
    const isOpen = p.id === deck.current
    const b = isOpen ? open : p.board
    const title = b?.title ?? p.shots[0]?.title ?? p.id
    const head = `Slide ${i + 1} (${p.id}): ${title}${isOpen ? '  (open: its items are #N, without the slide)' : ''}${p.madeBy ? '  [made by you]' : ''}`
    if (!b) return { head: `${head}  (a picture; can't be changed)`, body: [] as string[], i }
    return { head, body: slideBody(b, isOpen ? '' : p.id), i }
  })
  const render = () => blocks.map((x) => [x.head, ...x.body].join('\n')).join('\n\n')
  let text = render()
  // Too long: the slides furthest from the open one shrink to their titles first.
  const byDistance = blocks.filter((x) => x.i !== openAt).sort((a, b) => Math.abs(b.i - openAt) - Math.abs(a.i - openAt))
  for (const x of byDistance) {
    if (text.length <= max) break
    if (x.body.length) x.body = ['  (contents left out: too long)']
    text = render()
  }
  return text.length > max ? text.slice(0, max - 20) + '\n(deck cut short)' : text
}
