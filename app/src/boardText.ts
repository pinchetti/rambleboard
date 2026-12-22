import { TEMPLATES } from './templates'
import type { Board } from './types'
import { allInOrder } from './board'

/** The board as the model sees it: short, stable ids, nothing it doesn't need. */
export function boardText(b: Board, opts: { canvas?: boolean } = {}): string {
  const lines = [`Title: ${b.title}`]
  const t = TEMPLATES[b.template] ?? TEMPLATES.mindmap
  if (t.key !== 'mindmap') lines.push(`Template: ${t.name} (categories: ${t.categories.join(', ')}). ${t.hint}`)
  if (b.categories.length) lines.push(`Categories: ${b.categories.map((c) => c.name).join(', ')}`)
  const cat = (k: string) => b.categories.find((c) => c.key === k)?.name ?? k
  if (b.items.length) {
    lines.push('Items:')
    for (const { item: i } of allInOrder(b))
      lines.push(`${i.id} [${cat(i.category)}${i.also?.length ? `; also ${i.also.map(cat).join(', ')}` : ''}] ${i.text}${i.parent ? ` (under ${i.parent})` : ''}${i.ticked ? ' (ticked)' : ''}`)
  } else lines.push('Items: none yet')
  if (b.relations?.length) {
    lines.push('Relations:')
    for (const r of b.relations) lines.push(`${r.id} ${r.from} -> ${r.to}${r.label ? ` "${r.label}"` : ''}`)
  }
  if (opts.canvas !== false) {
    if (b.shapes.length) {
      lines.push('Canvas:')
      for (const s of b.shapes) {
        const label = s.label ? `"${s.label}"` : 'unlabelled'
        lines.push(`${s.id} ${s.kind} ${label}${s.icon ? ` icon=${s.icon}` : ''} at ${Math.round(s.x + s.w / 2)},${Math.round(s.y + s.h / 2)}`)
      }
    } else lines.push('Canvas: empty')
    if (b.links.length) {
      lines.push('Links:')
      for (const l of b.links) lines.push(`${l.from} -> ${l.to}${l.label ? ` "${l.label}"` : ''}`)
    }
  }
  return lines.join('\n')
}
