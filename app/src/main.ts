import { emptyBoard, LineStream, Store, upgradeBoard, type History } from './board'
import { DEMO_LINES, stressLines } from './demo'
import { ListView } from './list'
import { MindMapRenderer } from './render'
import { CanvasRenderer } from './canvasRender'
import { CardLayer } from './cards'
import { Brain, type View } from './brain'
import { Listener } from './listen'
import { cardFile, cardLibrary, health, makeCard, styleFromGuide, usage } from './api'
import { exportHtml, exportPng } from './exporter'
import { Cards } from './cardLife'
import { penStroke } from './pen'
import { TEMPLATES, type TemplateKey } from './templates'
import { deckHtml, slideImage, snapshot } from './slides'
import { addPage, deckSlides, deckToSave, linksTo, loadDeck, movePage, openPage, pageNumber, pageOf, pageTitle, removePage, type Deck } from './deck'
import { download, esc, stamp } from './exporter'
import type { Instant } from './commands'
import type { Actor, Board, Slide } from './types'
import { BUILT_IN, DEFAULT_THEME, findTheme, fontFaces, themedSvg, themeVars, validTheme, type Theme } from './theme'

const SAVE_KEY = 'rambleboard:board'
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

function load(): Board {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (raw) return upgradeBoard(JSON.parse(raw))
  } catch {
    /* fall through to an empty board */
  }
  return emptyBoard()
}

// Every slide is its own board (slice 10). The open one's board is saved on every change; the
// rest of the deck when it changes shape (a slide added, opened, moved, removed or re-pictured).
const DECK_KEY = 'rambleboard:deck'
function loadSavedDeck(): Deck {
  let raw: unknown = null
  try {
    raw = JSON.parse(localStorage.getItem(DECK_KEY) ?? 'null')
  } catch {
    /* start a deck from the saved board */
  }
  return loadDeck(raw, load())
}
const deck = loadSavedDeck()
/** Undo histories of the slides that aren't open. */
const histories = new Map<string, History>()
function saveDeck(): void {
  try {
    localStorage.setItem(DECK_KEY, JSON.stringify(deckToSave(deck)))
  } catch {
    log('could not save the slides: browser storage is full')
  }
}

const store = new Store(openPage(deck).board!)

// ── styles (slice 11): colours, fonts and brand voice for the whole deck ──

const STYLES_KEY = 'rambleboard:styles'
/** Styles people imported, kept in this browser for every deck. */
let imported: Theme[] = (() => {
  try {
    return (JSON.parse(localStorage.getItem(STYLES_KEY) ?? '[]') as unknown[]).map(validTheme).filter((t): t is Theme => !!t)
  } catch {
    return []
  }
})()
const allStyles = (): Theme[] => [...BUILT_IN.filter((b) => !imported.some((t) => t.name === b.name)), ...imported]
const theme = (): Theme => deck.theme ?? DEFAULT_THEME
/** The style as CSS for exports; nothing for the default look (it's already in the stylesheet). */
const styleCss = (): string => (deck.theme ? themeVars(deck.theme) + fontFaces(deck.theme) : '')
const themeEl = document.createElement('style')
themeEl.id = 'rb-theme'
document.head.append(themeEl)
themeEl.textContent = styleCss()
const mapSvg = $<HTMLElement>('board') as unknown as SVGSVGElement
const canvasSvg = $<HTMLElement>('canvas') as unknown as SVGSVGElement
const map = new MindMapRenderer(mapSvg)
const canvas = new CanvasRenderer(canvasSvg)
const cards = new CardLayer($('cards'), canvas)
const list = new ListView($('list'))
const listener = new Listener()
let view: View = 'map'
let selected: string | null = null

// ── status line ───────────────────────────────────────────────────────

const logEl = $('log')
function log(msg: string): void {
  const d = document.createElement('div')
  d.textContent = msg
  logEl.append(d)
  while (logEl.childElementCount > 4) logEl.firstElementChild?.remove()
  window.setTimeout(() => d.remove(), 9000)
}

const statusState = { stt: '…', model: '…', busy: false, cost: '' }
function paintStatus(): void {
  const b = brain.lastCall
  const call = b.totalMs ? ` · last call ${(b.firstLineMs / 1000).toFixed(1)} s to first line` : ''
  $('status').textContent = `speech: ${statusState.stt} · model: ${statusState.model}${statusState.busy ? ' (thinking…)' : ''}${call}${statusState.cost}`
}

// ── transcript strip ──────────────────────────────────────────────────

const lines: string[] = []
let partial = ''
function paintTranscript(): void {
  const el = $('transcript')
  el.replaceChildren(
    ...lines.slice(-2).map((t) => Object.assign(document.createElement('div'), { textContent: t })),
    ...(partial ? [Object.assign(document.createElement('div'), { textContent: partial, className: 'partial' })] : []),
  )
  el.classList.toggle('empty', !lines.length && !partial)
}

// ── state → screen ────────────────────────────────────────────────────

function select(key: string | null): void {
  selected = key
  if (key?.startsWith('#')) store.touch(key)
  map.select(key && !key.startsWith('S') ? key : null)
  canvas.select(key?.startsWith('S') ? key : null)
  if (view === 'list') list.render(store.board, selected)
}
map.onSelect = select
list.onSelect = select
canvas.onSelect = select
list.onTick = (id, ticked) => store.applyLine(`${ticked ? 'tick' : 'untick'} ${id}`, 'person')

store.subscribe((board, reason) => {
  const instant = reason !== 'op'
  if (reason === 'load') {
    map.clear()
    canvas.clear()
  }
  map.render(board, instant)
  canvas.render(board, instant)
  cards.render(board)
  if (view === 'list') list.render(board, selected)
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(board))
  } catch {
    /* storage full or blocked: the board still works */
  }
})
map.render(store.board, true)
canvas.render(store.board, true)
cards.render(store.board)

/** An empty board for the open slide (undoable): its title stays. */
function freshBoard(): Board {
  return emptyBoard(store.board.title)
}

function setView(v: View): void {
  view = v
  try {
    localStorage.setItem(SAVE_KEY + ':view', v)
  } catch {
    /* ignore */
  }
  $('list').hidden = v !== 'list'
  // Opacity, not display: text must stay measurable in hidden views.
  mapSvg.classList.toggle('off', v !== 'map')
  canvasSvg.classList.toggle('off', v !== 'canvas')
  cards.visible = v === 'canvas'
  for (const n of ['map', 'list', 'canvas'] as const) $(`view-${n}`).classList.toggle('on', v === n)
  if (v === 'list') list.render(store.board, selected)
  if (v === 'canvas') cards.position()
}

{
  const saved = localStorage.getItem(SAVE_KEY + ':view')
  if (saved === 'list' || saved === 'canvas') setView(saved)
}

// ── the brain: speech → commands, cards and model calls ───────────────

const actor = (): Actor => ($<HTMLSelectElement>('actor').value as Actor) || 'person'

function runInstant(cmd: Instant): void {
  if (cmd.kind === 'undo') store.undo()
  else if (cmd.kind === 'redo') store.redo()
  else if (cmd.kind === 'tick' || cmd.kind === 'untick') {
    const id = selected?.startsWith('#') ? selected : store.lastTouched
    if (id) store.applyLine(`${cmd.kind} ${id}`, 'person')
    else log('nothing to tick yet')
  } else if (cmd.kind === 'view') setView(cmd.view)
  else if (cmd.kind === 'stop') void setListen('off')
  else if (cmd.kind === 'template') setTemplate(cmd.key)
  else if (cmd.kind === 'slide') newSlide()
  else if (cmd.kind === 'style') {
    const t = findTheme(allStyles(), cmd.name)
    if (t) void setStyle(t)
    else log(`no style called "${cmd.name}" yet: import it from the Style menu`)
  }
}

// ── templates (slice 5) ───────────────────────────────────────────────

const templateSel = $<HTMLSelectElement>('template')
for (const t of Object.values(TEMPLATES)) templateSel.append(new Option(t.name, t.key))
templateSel.value = store.board.template
templateSel.addEventListener('change', () => setTemplate(templateSel.value as TemplateKey))

/** Lay the map out as a template. Items already filed elsewhere are offered to the model to re-file. */
function setTemplate(key: TemplateKey): void {
  if (store.board.template === key) {
    setView('map')
    return
  }
  const r = store.apply({ kind: 'template', key }, 'person')
  if (!r.ok) return log(r.error ?? 'could not switch template')
  setView('map')
  const t = TEMPLATES[key]
  const own = new Set(t.categories.map((c) => c.toLowerCase()))
  const stray = store.board.items.filter((i) => !own.has(i.category))
  const online = statusState.model !== 'offline (type to add)'
  if (t.categories.length && stray.length && online) {
    brain.instruct(
      `The board is now a ${t.name}. Move each existing item into one of ${t.categories.map((c) => `"${c}"`).join(', ')} where it clearly fits; leave the rest where they are. Don't add anything.`,
    )
  } else if (t.shape === 'tree' && store.board.items.length > 2 && !store.board.items.some((i) => i.parent) && online) {
    brain.instruct(
      `The board is now a hierarchy. Where an item is clearly a detail or part of another item in the same category, move it under that item (move #N under #M). Leave the rest where they are. Don't add anything.`,
    )
  }
}

const brain = new Brain(store, {
  view: () => view,
  voice: () => theme().voice ?? '',
  run: runInstant,
  card: (prompt) => requestCard(prompt),
  log,
  busy: (on) => {
    statusState.busy = on
    paintStatus()
  },
})

// ── slides (slice 6) ──────────────────────────────────────────────────

/** Finish running animations and glides, so a slide never catches something half drawn. */
function settle(): void {
  // A frame first: it may queue connectors (process arrows) that the flush then finishes.
  map.frame(250, performance.now() + 1000)
  map.queue.flush()
  canvas.queue.flush()
  map.frame(250, performance.now() + 1000)
  canvas.frame(0)
}

/** Pictures of the open slide for the sidebar and the exports: its map, and its drawing if it has one. */
function shoot(): void {
  const page = openPage(deck), b = store.board
  const drawing = b.shapes.length > 0 || b.cards.some((c) => c.status === 'ready')
  const shots: Slide[] = []
  if (b.items.length || b.categories.length || !drawing) shots.push({ ...snapshot(mapSvg, 'map', b.title, b), id: page.id, page: page.id })
  if (drawing) shots.push({ ...snapshot(canvasSvg, 'canvas', `${b.title} · drawing`, b), id: `${page.id}d`, page: page.id })
  page.shots = shots
}

/** Re-picture the open slide a moment after the board goes still, for its sidebar thumbnail. */
let shootTimer = 0
function shootSoon(): void {
  window.clearTimeout(shootTimer)
  shootTimer = window.setTimeout(() => {
    if (map.queue.length || canvas.queue.length) return shootSoon()
    settle() // nothing left to draw: this only lands glides and the camera
    shoot()
    saveDeck()
    paintPages()
  }, 1500)
}

/** Open another slide. Its board comes back with its own undo history. */
function goTo(id: string): void {
  const target = pageOf(deck, id)
  if (!target) return
  if (!target.board) return showPicture(id)
  showPicture(null)
  if (id === deck.current) return
  streaming++
  settle()
  shoot()
  window.clearTimeout(shootTimer)
  const cur = openPage(deck)
  cur.board = store.board
  deck.current = id
  histories.set(cur.id, store.swap(target.board, histories.get(id)))
  histories.delete(id)
  select(null)
  map.frame(250, performance.now() + 1000) // the camera goes straight to the new board
  saveDeck()
  paintPages()
}

/** A new, empty slide after this one, and open it. From a label: titled with it, and the label opens it. */
function newSlide(title = 'New slide', fromRef?: string): void {
  const page = addPage(deck, emptyBoard(title), fromRef ? deck.current : undefined)
  if (fromRef) {
    const r = store.apply({ kind: 'pagelink', ref: fromRef, page: page.id }, 'person')
    if (!r.ok) log(r.error ?? 'could not link the label')
  }
  goTo(page.id)
  log(`slide ${pageNumber(deck, page.id)}: ${title}`)
}

function renameSlide(id: string): void {
  const p = pageOf(deck, id)
  if (!p) return
  if (p.board && id !== deck.current) goTo(id)
  const t = window.prompt('Slide title', pageTitle(p))?.trim()
  if (!t) return
  if (p.board) {
    const r = store.apply({ kind: 'title', text: t }, 'person')
    if (!r.ok) log(r.error ?? 'could not rename')
  } else {
    for (const s of p.shots) s.title = t
    saveDeck()
    paintPages()
  }
}

function deleteSlide(id: string): void {
  const p = pageOf(deck, id)
  if (!p) return
  if (!window.confirm(`Delete slide ${pageNumber(deck, id)}, "${pageTitle(p)}"? This can't be undone.`)) return
  const wasOpen = id === deck.current
  const r = removePage(deck, id)
  if (!r.ok) return log("that's the only slide: use More → Clear this slide instead")
  histories.delete(id)
  if (r.open) {
    const next = pageOf(deck, r.open)!
    streaming++
    deck.current = next.id
    store.swap(next.board!, histories.get(next.id))
    histories.delete(next.id)
    select(null)
    map.frame(250, performance.now() + 1000)
  } else if (!wasOpen) {
    for (const ref of linksTo(store.board, id)) store.apply({ kind: 'pagelink', ref, page: null }, 'person')
  }
  saveDeck()
  paintPages()
}

// ── the slide sidebar ─────────────────────────────────────────────────

/** A picture-only slide (from before slides were boards), shown where the board is. */
let viewing: string | null = null
function showPicture(id: string | null): void {
  const el = $('picture')
  const p = id ? pageOf(deck, id) : undefined
  viewing = p?.shots[0] ? p.id : null
  el.hidden = !viewing
  if (p?.shots[0]) {
    el.querySelector('p')!.textContent = `Slide ${pageNumber(deck, p.id)} is a picture saved by an older version: it can be presented, not edited.`
    el.querySelector('img')!.src = slideImage({ svg: themedSvg(p.shots[0].svg, deck.theme) })
  }
  paintPages()
}

const pagesEl = $('pages')
let dragging: string | null = null
function paintPages(): void {
  $('slides').classList.toggle('on', !pagesEl.hidden)
  $('pages-count').textContent = String(deck.pages.length)
  $('pages-list').replaceChildren(
    ...deck.pages.map((p, i) => {
      const li = document.createElement('li')
      li.draggable = true
      li.dataset.id = p.id
      li.classList.toggle('on', p.id === (viewing ?? deck.current))
      li.classList.toggle('sub', !!p.from)
      li.classList.toggle('pic', !p.board)
      const shot = p.shots[0]
      li.innerHTML = `<span class="n">${i + 1}</span>${shot ? `<img alt="" src="${slideImage({ svg: themedSvg(shot.svg, deck.theme) })}">` : '<span class="blank"></span>'}<span class="t" title="Double-click to rename">${esc(pageTitle(p))}</span><button class="x" title="Delete slide">×</button>`
      li.title = p.board ? '' : 'A picture from an older version: it can be presented, not edited'
      li.onclick = () => goTo(p.id)
      li.querySelector<HTMLElement>('.t')!.ondblclick = (e) => {
        e.stopPropagation()
        renameSlide(p.id)
      }
      li.querySelector<HTMLButtonElement>('.x')!.onclick = (e) => {
        e.stopPropagation()
        deleteSlide(p.id)
      }
      li.ondragstart = (e) => {
        dragging = p.id
        e.dataTransfer?.setData('text/plain', p.id)
      }
      li.ondragover = (e) => e.preventDefault()
      li.ondrop = (e) => {
        e.preventDefault()
        if (!dragging || dragging === p.id) return
        movePage(deck, dragging, deck.pages.findIndex((x) => x.id === p.id))
        dragging = null
        saveDeck()
        paintPages()
      }
      return li
    }),
  )
  pagesEl.querySelector('li.on')?.scrollIntoView({ block: 'nearest' })
}

/** The whole deck, with the open slide pictured as it is now. */
function slidesNow(): Slide[] {
  settle()
  shoot()
  return deckSlides(deck)
}
const deckTitle = () => pageTitle(deck.pages[0])

function presentDeck(at = 0): void {
  const slides = slidesNow()
  const url = URL.createObjectURL(new Blob([deckHtml(deckTitle(), slides, deck.theme)], { type: 'text/html' }))
  window.open(`${url}#s${Math.max(0, at) + 1}`, '_blank')
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
$('slide').addEventListener('click', () => newSlide())
$('page-new').addEventListener('click', () => newSlide())
$('slides').addEventListener('click', () => {
  pagesEl.hidden = !pagesEl.hidden
  try {
    localStorage.setItem(SAVE_KEY + ':sidebar', pagesEl.hidden ? 'off' : 'on')
  } catch {
    /* ignore */
  }
  paintPages()
  map.resize()
  cards.position()
})
if (localStorage.getItem(SAVE_KEY + ':sidebar') === 'off') pagesEl.hidden = true
$('present').addEventListener('click', () => {
  const at = viewing ?? deck.current
  presentDeck(Math.max(0, deckSlides(deck).findIndex((s) => s.page === at)))
})
$('export-deck').addEventListener('click', () => {
  download(`rambleboard-deck-${stamp()}.html`, new Blob([deckHtml(deckTitle(), slidesNow(), deck.theme)], { type: 'text/html' }))
})
$('export-pptx').addEventListener('click', async () => {
  const slides = slidesNow()
  const btn = $('export-pptx') as HTMLButtonElement
  btn.disabled = true
  log(`making PowerPoint (${slides.length} slide${slides.length === 1 ? '' : 's'})…`)
  try {
    const { pptxDeck, browserRasterize } = await import('./pptx')
    const data = await pptxDeck(deckTitle(), slides, browserRasterize, theme())
    download(`rambleboard-deck-${stamp()}.pptx`, new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }))
    log('PowerPoint saved')
  } catch (e) {
    log(`PowerPoint failed: ${e instanceof Error ? e.message : e}`)
  } finally {
    btn.disabled = false
  }
})
store.subscribe((board, reason) => {
  templateSel.value = board.template
  if (reason !== 'load') shootSoon()
  if (reason === 'op' && viewing) showPicture(null)
  // The sidebar shows titles: keep the open one's current.
  const li = pagesEl.querySelector('li.on .t')
  if (li && li.textContent !== board.title) li.textContent = board.title
})
saveDeck()
if (!openPage(deck).shots.length) shootSoon()
paintPages()

// ── right-click a label: a new slide from it (slice 10) ───────────────

interface Label {
  ref: string
  text: string
  link?: string
}
/** The label under the pointer: an item, a heading or a canvas shape (not the title: that's this slide). */
function labelAt(target: EventTarget | null): Label | null {
  const key = (target as Element | null)?.closest?.('[data-key]')?.getAttribute('data-key')
  const b = store.board
  if (!key || key === 'root') return null
  if (key.startsWith('cat:')) {
    const c = b.categories.find((x) => `cat:${x.key}` === key)
    return c ? { ref: key, text: c.name, link: c.link } : null
  }
  if (/^S\d/.test(key)) {
    const sh = b.shapes.find((x) => x.id === key)
    return sh && sh.label ? { ref: key, text: sh.label, link: sh.link } : null
  }
  const it = b.items.find((x) => x.id === key)
  return it ? { ref: key, text: it.text, link: it.link } : null
}

const menu = $('ctx')
function closeMenu(): void {
  menu.hidden = true
}
function openMenu(x: number, y: number, l: Label): void {
  const to = l.link ? pageOf(deck, l.link) : undefined
  const entries: [string, () => void][] = to
    ? [
        [`Go to slide ${pageNumber(deck, to.id)}: ${pageTitle(to)}`, () => goTo(to.id)],
        ['Unlink', () => void store.apply({ kind: 'pagelink', ref: l.ref, page: null }, 'person')],
      ]
    : [[`New slide: "${l.text}"`, () => newSlide(l.text, l.ref)]]
  menu.replaceChildren(
    ...entries.map(([text, run]) => {
      const b = document.createElement('button')
      b.setAttribute('role', 'menuitem')
      b.textContent = text
      b.onclick = () => {
        closeMenu()
        run()
      }
      return b
    }),
  )
  menu.hidden = false
  const r = menu.getBoundingClientRect()
  menu.style.left = `${Math.min(x, window.innerWidth - r.width - 8)}px`
  menu.style.top = `${Math.min(y, window.innerHeight - r.height - 8)}px`
  menu.querySelector('button')?.focus()
}
for (const el of [mapSvg, canvasSvg, $('list')] as Element[]) {
  el.addEventListener('contextmenu', (e) => {
    const l = labelAt(e.target)
    if (!l) return
    e.preventDefault()
    const me = e as MouseEvent
    openMenu(me.clientX, me.clientY, l)
  })
  // Double-click a linked label to open its slide.
  el.addEventListener('dblclick', (e) => {
    const l = labelAt(e.target)
    if (l?.link && pageOf(deck, l.link)) goTo(l.link)
  })
}
window.addEventListener('pointerdown', (e) => {
  if (!menu.hidden && !menu.contains(e.target as Node)) closeMenu()
})
window.addEventListener('blur', closeMenu)

// ── the Style menu ────────────────────────────────────────────────────

const styleSel = $<HTMLSelectElement>('style')
function paintStyleSel(): void {
  const cur = theme().name
  styleSel.replaceChildren(
    ...allStyles().map((t) => new Option(`Style: ${t.name}`, t.name, false, t.name === cur)),
    ...(allStyles().some((t) => t.name === cur) ? [] : [new Option(`Style: ${cur}`, cur, false, true)]),
    Object.assign(new Option('──────────', ''), { disabled: true }),
    new Option('Import a style…', '@import'),
    new Option('Brand voice…', '@voice'),
    new Option('Save this style as a file', '@export'),
  )
  styleSel.value = cur
}

/** Redraw the open board from scratch: label sizes depend on the fonts. */
function redraw(): void {
  map.clear()
  canvas.clear()
  map.render(store.board, true)
  canvas.render(store.board, true)
  cards.render(store.board)
  if (view === 'list') list.render(store.board, selected)
  map.frame(250, performance.now() + 1000)
}

/** Wait for a style's own fonts, so labels are measured in them. */
async function fontsOf(t: Theme): Promise<void> {
  if (!document.fonts) return
  const fams = [...new Set((t.fontFiles ?? []).map((f) => f.family))]
  await Promise.all(fams.map((f) => document.fonts.load(`16px '${f}'`).catch(() => [])))
}

async function setStyle(t: Theme): Promise<void> {
  deck.theme = t.name === DEFAULT_THEME.name && !t.voice ? undefined : t
  themeEl.textContent = styleCss()
  saveDeck()
  paintStyleSel()
  await fontsOf(t)
  redraw()
  shootSoon()
  if (viewing) showPicture(viewing)
  else paintPages()
  log(`style: ${t.name}`)
}

function saveStyles(): void {
  try {
    localStorage.setItem(STYLES_KEY, JSON.stringify(imported))
  } catch {
    log('could not keep the style for next time: browser storage is full')
  }
}

styleSel.addEventListener('change', () => {
  const v = styleSel.value
  paintStyleSel()
  if (v === '@import') return $('style-file').click()
  if (v === '@voice') {
    const t = theme()
    const voice = window.prompt(
      'Brand voice: how should new labels and cards be worded? (e.g. "Plain, warm words. No jargon. Short.") Leave empty for none.',
      t.voice ?? '',
    )
    if (voice === null) return
    const next = validTheme({ ...t, voice: voice.trim() }) ?? t
    if (imported.some((x) => x.name === t.name)) {
      imported = imported.map((x) => (x.name === t.name ? next : x))
      saveStyles()
    }
    void setStyle(next)
    return
  }
  if (v === '@export') {
    const t = theme()
    download(`${t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.style.json`, new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' }))
    return
  }
  const t = allStyles().find((x) => x.name === v)
  if (t) void setStyle(t)
})

$<HTMLInputElement>('style-file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  const text = await f.text()
  let t: Theme | null = null
  if (/\.json$/i.test(f.name)) {
    try {
      t = validTheme(JSON.parse(text))
    } catch {
      /* reported below */
    }
    if (!t) return log(`${f.name} is not a Rambleboard style file`)
  } else {
    log(`reading ${f.name} for colours, fonts and voice…`)
    try {
      t = validTheme(await styleFromGuide(text))
    } catch (err) {
      return log(`could not read the style guide: ${(err as Error).message}`)
    }
    if (!t) return log('the style guide gave no usable style')
  }
  imported = [...imported.filter((x) => x.name !== t!.name), t]
  saveStyles()
  await setStyle(t)
})
paintStyleSel()
if (deck.theme?.fontFiles?.length) void fontsOf(deck.theme).then(redraw)

// ── cards ─────────────────────────────────────────────────────────────

/** The style, told to the card model so cards match the board. */
function cardStyle(): string {
  const t = deck.theme
  if (!t) return ''
  const c = t.colors
  return `Colours: background ${c.card}, page ${c.paper}, text ${c.ink}, headings ${c.heading}, accent ${c.accent}. Fonts (CSS): headings ${t.fonts.headings}; text ${t.fonts.labels}.${t.voice ? ` Voice: ${t.voice}` : ''}`
}
const cardLife = new Cards(store, (prompt) => makeCard(prompt, cardStyle()), () => setView('canvas'))
function requestCard(prompt: string): void {
  void cardLife.request(prompt)
}
cards.onPlace = (id, x, y, w, h) => cardLife.move(id, x, y, w, h)
cards.onClose = (id) => cardLife.close(id)
cards.onRetry = (id) => void cardLife.retry(id)

$('card').addEventListener('click', () => {
  const p = window.prompt('What should the card show? (e.g. "how a context window fills up")')
  if (p?.trim()) requestCard(p.trim())
})

void cardLibrary().then((items) => {
  const sel = $<HTMLSelectElement>('library')
  for (const it of items) sel.append(new Option(it.name, it.file))
  sel.addEventListener('change', async () => {
    const file = sel.value
    sel.value = ''
    if (!file) return
    try {
      cardLife.fromLibrary(items.find((i) => i.file === file)?.name ?? file, await cardFile(file))
    } catch (e) {
      log((e as Error).message)
    }
  })
})

// ── drawing ───────────────────────────────────────────────────────────

canvas.onStroke = (pts, at) => {
  const r = penStroke(store, pts, at)
  if (!r.ok) log(r.error ?? 'could not draw that')
  if (r.labelMe) brain.drew(r.labelMe.id, r.labelMe.kind, r.labelMe.at)
}
canvas.onPlace = (id, x, y) => store.apply({ kind: 'place', ref: id, x, y }, 'person')

// ── listening ─────────────────────────────────────────────────────────

listener.onPartial = (p) => {
  partial = p.text
  paintTranscript()
}
listener.onFinal = (p) => {
  partial = ''
  lines.push(p.text)
  if (lines.length > 50) lines.shift()
  paintTranscript()
  brain.hear(p, listener.mode === 'ptt' ? 'presenter' : 'room')
}
listener.onStatus = (s) => log(s)

async function setListen(mode: 'off' | 'room' | 'ptt'): Promise<void> {
  $<HTMLSelectElement>('listen').value = mode
  try {
    if (mode === 'off') await listener.stop()
    else {
      const r = await listener.start(mode, $<HTMLInputElement>('system').checked)
      if (mode === 'room' && $<HTMLInputElement>('system').checked && !r.system)
        log('meeting audio not shared: only your microphone is heard')
      if (mode === 'ptt') log('push-to-talk: hold Space while you speak')
    }
  } catch (e) {
    log((e as Error).message)
    $<HTMLSelectElement>('listen').value = 'off'
    await listener.stop()
  }
  document.body.classList.toggle('listening', listener.mode !== 'off')
}
$<HTMLSelectElement>('listen').addEventListener('change', (e) => void setListen((e.target as HTMLSelectElement).value as 'off' | 'room' | 'ptt'))

$<HTMLInputElement>('file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  try {
    const speed = Number($<HTMLSelectElement>('speed').value) || 1
    $<HTMLSelectElement>('listen').value = 'off'
    const secs = await listener.playFile(f, speed, () => log('recording finished'))
    log(`playing ${f.name} (${Math.round(secs)} s at ${speed}x) as room audio`)
  } catch (err) {
    log((err as Error).message)
  }
})

// ── input box ─────────────────────────────────────────────────────────

function selectedCategoryName(): string | undefined {
  if (!selected) return undefined
  const key = selected.startsWith('cat:') ? selected.slice(4) : store.board.items.find((i) => i.id === selected)?.category
  return store.board.categories.find((c) => c.key === key)?.name
}

function runLine(line: string, who: Actor): void {
  // "> words": as if said out loud (presenter), e.g. to try the model without a mic.
  if (line.startsWith('>')) {
    const t = performance.now()
    const text = line.slice(1).trim()
    lines.push(text)
    paintTranscript()
    brain.hear({ text, start: t - 1500, end: t }, view === 'canvas' ? 'presenter' : 'room')
    return
  }
  // Plain text with a canvas shape selected: label it.
  if (selected?.startsWith('S') && who === 'person' && !/^\w+\s+[#SLC]\d/i.test(line) && !line.includes('"')) {
    const r = store.applyLine(`label ${selected} "${line.replace(/"/g, "'")}"`, 'person')
    if (!r.ok) log(`refused: ${r.error}`)
    return
  }
  const r = store.applyLine(line, who, { loose: who === 'person', defaultCategory: selectedCategoryName() })
  if (!r.ok) log(`refused: ${line}  (${r.error})`)
}

let streaming = 0
function stream(src: string[], gapMs: number, onDone?: () => void): void {
  const run = ++streaming
  const ls = new LineStream(store, 'model', (line, error) => log(`refused: ${line}  (${error})`))
  let i = 0
  const next = () => {
    if (run !== streaming) return
    if (i >= src.length) {
      ls.end()
      onDone?.()
      return
    }
    ls.push(src[i++] + '\n')
    window.setTimeout(next, gapMs)
  }
  next()
}

$('input').addEventListener('submit', (e) => {
  e.preventDefault()
  const input = $<HTMLInputElement>('line')
  const ls = input.value.split(/\r?\n/).filter((l) => l.trim())
  input.value = ''
  if (ls.length === 1) runLine(ls[0], actor())
  else if (actor() === 'model') stream(ls, 700)
  else for (const l of ls) runLine(l, 'person')
})
$('line').addEventListener('paste', (e) => {
  const text = (e as ClipboardEvent).clipboardData?.getData('text') ?? ''
  if (!text.includes('\n')) return
  e.preventDefault()
  const ls = text.split(/\r?\n/).filter((l) => l.trim())
  if (actor() === 'model') stream(ls, 700)
  else for (const l of ls) runLine(l, 'person')
})

// ── buttons and keys ──────────────────────────────────────────────────

$('view-map').addEventListener('click', () => setView('map'))
$('view-list').addEventListener('click', () => setView('list'))
$('view-canvas').addEventListener('click', () => setView('canvas'))
$('undo').addEventListener('click', () => store.undo())
$('redo').addEventListener('click', () => store.redo())
$('clear').addEventListener('click', () => {
  streaming++
  store.reset(freshBoard())
})
$('demo').addEventListener('click', () => {
  streaming++
  store.reset(freshBoard())
  setView('map')
  stream(DEMO_LINES, 1400)
})
$('stress').addEventListener('click', () => {
  streaming++
  store.reset(freshBoard())
  setView('map')
  perf.start()
  stream(stressLines(50), 300, () => perf.stopWhenIdle())
})
$('export-png').addEventListener('click', () => {
  const target = view === 'canvas' ? canvasSvg : mapSvg
  exportPng(target, view === 'canvas' ? 'canvas' : 'map', styleCss()).catch((e) => log((e as Error).message))
})
$('export-html').addEventListener('click', () => exportHtml(store.board, mapSvg, canvasSvg, styleCss()))

const reducedBox = $<HTMLInputElement>('reduced')
reducedBox.checked = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const applyReduced = () => {
  map.reduced = reducedBox.checked
  canvas.reduced = reducedBox.checked
}
applyReduced()
reducedBox.addEventListener('change', applyReduced)

let spaceDown = false
window.addEventListener('keydown', (e) => {
  const typing = (e.target as HTMLElement).closest('input, select, textarea')
  if (typing) {
    if (e.key === 'Escape') (e.target as HTMLElement).blur()
    return
  }
  if (!menu.hidden) {
    if (e.key === 'Escape') closeMenu()
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const k = e.key
  if (k === ' ') {
    e.preventDefault()
    if (!e.repeat && !spaceDown && listener.mode === 'ptt') {
      spaceDown = true
      document.body.classList.add('talking')
      listener.pttDown()
    }
    return
  }
  if (k === 'z') store.undo()
  else if (k === 'Z' || k === 'y') store.redo()
  else if (k === 't' || k === 'T') runInstant({ kind: 'tick' })
  else if (k === 'l' || k === 'L') setView('list')
  else if (k === 'm' || k === 'M') setView('map')
  else if (k === 'c' || k === 'C') setView('canvas')
  else if (k === 's' || k === 'S') newSlide()
  else if (k === 'Delete' || k === 'Backspace') {
    if (selected && /^(#\d|S\d)/.test(selected)) store.applyLine(`remove ${selected}`, 'person')
  } else if (k === 'Escape') select(null)
  else if (k === '/') $('line').focus()
  else return
  e.preventDefault()
})
window.addEventListener('keyup', (e) => {
  if (e.key === ' ' && spaceDown) {
    spaceDown = false
    document.body.classList.remove('talking')
    listener.pttUp()
  }
})
window.addEventListener('resize', () => {
  closeMenu()
  map.resize()
  cards.position()
})

// ── service status ────────────────────────────────────────────────────

async function poll(): Promise<void> {
  const h = await health()
  if (!h) {
    statusState.stt = 'service not running'
    statusState.model = 'offline (type to add)'
  } else {
    statusState.stt = h.stt.ready ? `ready (${h.stt.model})` : h.stt.error ? `error: ${h.stt.error}` : 'loading…'
    statusState.model = `${h.model.provider} ${h.model.board}`
  }
  const u = await usage()
  statusState.cost = u && u.calls ? ` · ${u.calls} calls${u.cost_per_hour != null ? `, $${u.cost.toFixed(4)} so far` : ''}` : ''
  paintStatus()
}
void poll()
window.setInterval(() => void poll(), 5000)

// ── frame loop + frame-time measurement ───────────────────────────────

const perf = {
  frames: [] as number[],
  on: false,
  waiting: false,
  start() {
    this.frames = []
    this.on = true
    this.waiting = false
    $('perf').textContent = 'measuring…'
  },
  stopWhenIdle() {
    this.waiting = true
  },
  report() {
    const f = [...this.frames].sort((a, b) => a - b)
    const q = (p: number) => f[Math.min(f.length - 1, Math.floor(p * f.length))]
    const r = { frames: f.length, p50: q(0.5), p95: q(0.95), max: f[f.length - 1], over20ms: f.filter((x) => x > 20).length }
    $('perf').textContent =
      `stress: ${r.frames} frames · p50 ${r.p50.toFixed(1)} ms · p95 ${r.p95.toFixed(1)} ms\n` +
      `max ${r.max.toFixed(1)} ms · frames over 20 ms: ${r.over20ms}`
    ;(window as unknown as { rbPerf: unknown }).rbPerf = r
  },
}

const meter = $('meter').firstElementChild as HTMLElement
let last = performance.now()
function loop(now: number): void {
  const raw = now - last
  const dt = Math.min(100, raw)
  last = now
  if (perf.on) perf.frames.push(raw)
  map.frame(dt, now)
  canvas.frame(dt)
  if (view === 'canvas') cards.position()
  meter.style.width = `${Math.min(100, listener.level * 140).toFixed(0)}%`
  if (perf.on && perf.waiting && map.queue.length === 0) {
    perf.on = false
    perf.report()
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

// Handy for testing from the console.
;(window as unknown as { rb: unknown }).rb = { store, map, canvas, list, brain, listener, stream, setView, runLine, deck, goTo, newSlide, setStyle, allStyles, deckHtml: () => deckHtml(deckTitle(), slidesNow()), pptx: async () => { const m = await import('./pptx'); return m.pptxDeck(deckTitle(), slidesNow(), m.browserRasterize) } }
