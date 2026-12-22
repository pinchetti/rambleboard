/**
 * Controls that match the style (slice 16): which set of buttons a style gets, and an icon on
 * every button. How each set looks is in controls.css, under body[data-controls=…]. Only the live
 * page has controls; exports have none.
 */
import type { Controls, Theme } from './theme'

/** The set a style asks for, or the one its look calls for. */
export function controlsOf(t: Theme): Controls {
  const l = t.look ?? {}
  if (l.controls) return l.controls
  if (l.circuit) return 'neon'
  if (l.leather) return 'leather'
  if (l.pattern === 'cork') return 'panel'
  if (l.pattern === 'chalk') return 'chalk'
  if (l.heading === 'bubble') return 'bubble'
  return l.crisp ? 'clean' : 'plain'
}

/** Sticks of chalk. Neighbours in this list look different; buttons take them in turn. */
export const CHALKS = ['#f0d774', '#6fb2e6', '#ec8a97', '#a5d08e', '#f4f0e4', '#b99bd8', '#f2b27c', '#a4d8d6', '#e6a3c8']
/** How worn the ends are: shapes in controls.css. No factor in common with the colours, so 45 sticks differ. */
const WEAR = 5

/** Line drawings on a 24 x 24 grid, coloured by the button. */
const ICON = {
  map: '<circle cx="12" cy="12" r="3.2"/><circle cx="4.5" cy="5.5" r="2"/><circle cx="19.5" cy="5.5" r="2"/><circle cx="4.5" cy="18.5" r="2"/><circle cx="19.5" cy="18.5" r="2"/><path d="M6 7l3.6 3M18 7l-3.6 3M6 17l3.6-3M18 17l-3.6-3"/>',
  list: '<path d="M3 6l1.7 1.7L8 4.5M3 13l1.7 1.7L8 11.5M4 19.5h3M11.5 6H21M11.5 13H21M11.5 19.5H21"/>',
  draw: '<path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="M14.5 6l3.5 3.5"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M10 9.5V20"/>',
  board: '<path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/><path d="M9.8 19h4.4M10.8 21.5h2.4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7"/>',
  undo: '<path d="M8 4L3.5 8.5 8 13"/><path d="M4 8.5h10a6 6 0 0 1 0 12H9"/>',
  redo: '<path d="M16 4l4.5 4.5L16 13"/><path d="M20 8.5H10a6 6 0 0 0 0 12h5"/>',
  card: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M10 8.8l5.5 3.2-5.5 3.2z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.6-2.2-.5-1.6.4-2.8 2-2.8H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><path d="M7.5 12h.01M9.5 7.8h.01M14.5 7.8h.01"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14.2c1 1.6 2.4 2.3 4 2.3s3-.7 4-2.3M9 9.5h.01M15 9.5h.01"/>',
  plus: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M12 8.5v7M8.5 12h7"/>',
  slides: '<rect x="7" y="4" width="14" height="10.5" rx="1.5"/><path d="M4.5 8v9.5H17M2 11.5V21h12"/>',
  picture: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M3.5 17.5l5-4.5 3.5 3 4-4.5 4.5 4.5"/>',
  export: '<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M4 13.5V20h16v-6.5"/>',
  more: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.3"/><circle cx="8.5" cy="17" r="2.3"/>',
  play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  clear: '<path d="M4 6.5h16M9 6.5V4h6v2.5M6 6.5L7 20.5h10l1-14M10 10.5v6M14 10.5v6"/>',
  present: '<path d="M3 4h18M4.5 4v11h15V4M12 15v2.5M8 21l4-3.5 4 3.5"/>',
  deck: '<path d="M6 3h8l4 4v5"/><path d="M6 3v18h5M14 3v4h4M17.5 21v-6.5M14.5 17.5l3-3 3 3"/>',
  chart: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  save: '<path d="M4 4h12.5L20 7.5V20H4z"/><path d="M8 4v5h7V4M7.5 20v-6.5h9V20"/>',
  open: '<path d="M3 19V5h6l2 2.5h8V11"/><path d="M3 19l3-8h16l-3 8z"/>',
  enter: '<path d="M12 4.5v15M4.5 12h15"/>',
  yes: '<path d="M4.5 12.5l5 5L19.5 7"/>',
  no: '<path d="M6 6l12 12M18 6L6 18"/>',
}
export type IconName = keyof typeof ICON

/** Which icon each control has, by id. */
const ICONS: Record<string, IconName> = {
  'view-map': 'map', 'view-list': 'list', 'view-canvas': 'draw', template: 'layout', 'board-mode': 'board', listen: 'mic',
  undo: 'undo', redo: 'redo', card: 'card', style: 'palette', icons: 'smile', slide: 'plus', slides: 'slides',
  'export-png': 'picture', 'export-html': 'export', more: 'more', demo: 'play', stress: 'bolt', clear: 'clear',
  'page-new': 'plus', present: 'present', 'export-deck': 'deck', 'export-pptx': 'chart', 'save-deck': 'save', 'open-deck': 'open',
  add: 'enter',
}
/** What a control is about, for styles that colour by meaning (Cyberpunk). */
const TONES: Record<string, 'good' | 'bad'> = {
  clear: 'bad', 'export-png': 'good', 'export-html': 'good', 'export-deck': 'good', 'export-pptx': 'good', 'save-deck': 'good',
}

function iconEl(doc: Document, name: IconName): HTMLElement {
  const s = doc.createElement('span')
  s.className = 'bi'
  s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`
  return s
}

let next = 0
/** Numbered in turn, so no two sticks of chalk near each other are alike. */
function stick(el: HTMLElement): void {
  const n = next++
  el.dataset.c = String(n % CHALKS.length)
  el.dataset.v = String(n % WEAR)
}

/** Make a button one of the style's: its icon, then its words. */
export function dressButton(b: HTMLElement, icon: IconName | undefined = ICONS[b.id]): void {
  if (b.classList.contains('btn')) return
  stick(b)
  const words = b.ownerDocument.createElement('span')
  words.className = 'bt'
  words.append(...b.childNodes)
  b.append(...(icon ? [iconEl(b.ownerDocument, icon)] : []), words)
  if (TONES[b.id]) b.dataset.tone = TONES[b.id]
  b.classList.add('btn')
}

/** Every button and menu under `root` that belongs to the page itself. */
export function dress(root: HTMLElement): void {
  const doc = root.ownerDocument
  for (const el of root.querySelectorAll<HTMLElement>('header.bar button, header.bar summary, header.bar select, #pages button:not(.x), #input button')) {
    if (el.tagName !== 'SELECT') {
      dressButton(el)
      continue
    }
    if (el.parentElement!.classList.contains('sel')) continue
    const box = doc.createElement('span')
    box.className = 'sel'
    stick(box)
    el.before(box)
    if (ICONS[el.id]) box.append(iconEl(doc, ICONS[el.id]))
    box.append(el)
  }
}
