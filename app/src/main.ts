import { emptyBoard, labelOf, type Label } from './board'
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
import { CardBox } from './cardBox'
import { isFree } from './arrange'
import { penStroke } from './pen'
import { headingsFor, linesFor, setHeadings, setLines } from './rough'
import { LOCAL_STYLES } from './localStyles'
import { TEMPLATES, type TemplateKey } from './templates'
import { deckHtml, slideImage } from './slides'
import { pageNumber, pageOf, pageTitle } from './deck'
import { browserKeeper, DECK_FILE, deckFile, deckFileName, readDeckFile, SavedDeck } from './saved'
import { TypedLines } from './typed'
import { DeckSession } from './session'
import { SlideCamera } from './camera'
import { deckTheme, StyleLibrary, styleFileName } from './styles'
import { download, esc, stamp } from './exporter'
import type { Instant } from './commands'
import type { Actor, Board, Op } from './types'
import { DEFAULT_THEME, backdropCss, fontFaces, forCards, themedSvg, themeVars, type Theme } from './theme'
import { Chips } from './chips'
import { controlsOf, dress, dressButton } from './controls'
import { PartnerStream } from './partner'
import { deckText } from './deckText'
import { SYNTH_MARK } from './board'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

// Every slide is its own board (slice 10). The open one's board is kept on every change; the
// rest of the deck when it changes shape (a slide added, opened, moved, removed or re-pictured).
const saved = new SavedDeck(browserKeeper(), (what) => log(`could not save ${what}: browser storage is full`))
const deck = saved.open()

// ── styles (slice 11): colours, fonts and brand voice for the whole deck ──

/** The styles this browser knows; imported ones are kept here for every deck. */
const styles = new StyleLibrary(saved.styles, (text) => styleFromGuide(text), LOCAL_STYLES)
const theme = (): Theme => deck.theme ?? DEFAULT_THEME
/** The style as CSS for exports; nothing for the default look (it's already in the stylesheet). */
const styleCss = (): string => (deck.theme ? themeVars(deck.theme) + fontFaces(deck.theme) : '') + backdropCss(theme())
const themeEl = document.createElement('style')
themeEl.id = 'rb-theme'
document.head.append(themeEl)
/** Put the style on the page: its CSS and its set of buttons (slice 16). */
function wearStyle(): void {
  themeEl.textContent = styleCss()
  document.body.dataset.controls = controlsOf(theme())
}
dress(document.body)
wearStyle()
setLines(linesFor(theme().look))
setHeadings(headingsFor(theme().look))
const mapSvg = $<HTMLElement>('board') as unknown as SVGSVGElement
const canvasSvg = $<HTMLElement>('canvas') as unknown as SVGSVGElement
const map = new MindMapRenderer(mapSvg)
const canvas = new CanvasRenderer(canvasSvg)
/** Words as icons (slice 13): this browser's choice, set before the first board is drawn. */
let iconsOn = localStorage.getItem('rb-icons') === 'on'
map.setIcons(iconsOn)
canvas.setIcons(iconsOn)
const cards = new CardLayer($('cards'), canvas)
const list = new ListView($('list'))
const listener = new Listener()
const camera = new SlideCamera(
  { svg: mapSvg, frame: (dt, now) => map.frame(dt, now), queue: map.queue },
  { svg: canvasSvg, frame: (dt) => canvas.frame(dt), queue: canvas.queue },
)
const session = new DeckSession(deck, { picture: (b, page) => camera.shots(b, page), save: (d) => saved.keepDeck(d) })
const store = session.store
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
/** Something was dragged to another place (slice 15). */
function arrange(op: Op): void {
  const r = store.apply(op, 'person')
  if (!r.ok && !r.error?.endsWith('already there')) log(r.error ?? 'could not move that')
}
map.onArrange = arrange
list.onArrange = arrange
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
  map.setRoom(cards.room())
  if (view === 'list') list.render(board, selected)
  saved.keepBoard(board)
})
map.render(store.board, true)
canvas.render(store.board, true)
cards.render(store.board)
map.setRoom(cards.room())

/** An empty board for the open slide (undoable): its title stays. */
function freshBoard(): Board {
  return emptyBoard(store.board.title)
}

function setView(v: View): void {
  view = v
  saved.view = v
  $('list').hidden = v !== 'list'
  // Opacity, not display: text must stay measurable in hidden views.
  mapSvg.classList.toggle('off', v !== 'map')
  canvasSvg.classList.toggle('off', v !== 'canvas')
  cards.visible = v !== 'list'
  for (const n of ['map', 'list', 'canvas'] as const) $(`view-${n}`).classList.toggle('on', v === n)
  if (v === 'list') list.render(store.board, selected)
  if (v !== 'list') cards.position()
}

setView(saved.view)

// ── the brain: speech → commands, cards and model calls ───────────────

const actor = (): Actor => ($<HTMLSelectElement>('actor').value as Actor) || 'person'

function runInstant(cmd: Instant): void {
  if (cmd.kind === 'undo') session.undo()
  else if (cmd.kind === 'redo') store.redo()
  else if (cmd.kind === 'tick' || cmd.kind === 'untick') {
    const id = selected?.startsWith('#') ? selected : store.lastTouched
    if (id) store.applyLine(`${cmd.kind} ${id}`, 'person')
    else log('nothing to tick yet')
  } else if (cmd.kind === 'view') setView(cmd.view)
  else if (cmd.kind === 'stop') void setListen('off')
  else if (cmd.kind === 'template') setTemplate(cmd.key)
  else if (cmd.kind === 'slide') newSlide()
  else if (cmd.kind === 'cardbox') void cardBox.open()
  else if (cmd.kind === 'yes') {
    const t = chips.accept()
    if (t) brain.accept(t)
    else log(chips.list.length ? 'that one offers a choice: say which, or click it' : 'no suggestion to accept')
  } else if (cmd.kind === 'mode') {
    setMode(cmd.mode)
  } else if (cmd.kind === 'icons') {
    setIcons(cmd.on)
  } else if (cmd.kind === 'no') {
    if (!chips.dismiss()) log('no suggestion to dismiss')
  } else if (cmd.kind === 'style') {
    const t = styles.find(cmd.name)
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
  } else if (t.shape === 'graph' && store.board.items.length > 2 && !store.board.relations.length && online) {
    brain.instruct(
      `The board is now a graph. Where items already on the board clearly belong to more than one category, add those memberships (also #N in "Category"); where two of them clearly connect, join them (link #A -> #B "label"). Don't add items, and don't guess.`,
    )
  }
}

// ── the thinking partner (slice 12): whole-deck analysis, suggestion chips ──

const chips = new Chips()
const chipsEl = $('chips')
function paintChips(): void {
  chipsEl.replaceChildren(
    ...chips.list.map((c) => {
      const el = document.createElement('div')
      el.className = 'chip'
      el.innerHTML = `<span class="mark">${SYNTH_MARK}</span><span class="t"></span><button class="ok" title="Do it (or say: Board, yes)">Yes</button><button class="x" title="Dismiss (or say: Board, no)" aria-label="Dismiss">×</button>`
      el.querySelector('.t')!.textContent = c.text
      const ok = el.querySelector<HTMLButtonElement>('.ok')!
      ok.onclick = () => {
        const t = chips.accept(c.id)
        if (t) brain.accept(t)
      }
      // A choice: a button for each answer instead of Yes.
      if (c.options.length)
        ok.replaceWith(
          ...c.options.map((o) => {
            const b = document.createElement('button')
            b.className = 'ok'
            b.textContent = o
            b.title = `Or say: Board, ${o}`
            b.onclick = () => {
              const got = chips.choose(c.id, o)
              if (got) brain.choose(got.text, got.option)
            }
            dressButton(b)
            return b
          }),
        )
      else dressButton(ok, 'yes')
      el.querySelector<HTMLButtonElement>('.x')!.onclick = () => chips.dismiss(c.id)
      return el
    }),
  )
}
chips.onChange = paintChips
/** Set from /api/health: the service has a partner model switched on. */
let partnerOn = false
/** Who answers "Board, …": the thinking partner or the scribe. Kept in this browser. */
type BoardMode = 'partner' | 'scribe'
let boardMode: BoardMode = localStorage.getItem('rb-board-mode') === 'scribe' ? 'scribe' : 'partner'
const modeSel = $<HTMLSelectElement>('board-mode')
function paintMode(): void {
  modeSel.value = partnerOn ? boardMode : 'scribe'
  ;(modeSel.querySelector('option[value="partner"]') as HTMLOptionElement).disabled = !partnerOn
  modeSel.title = partnerOn ? '' : 'The service has no thinking partner (older version, offline, or RB_PARTNER=off)'
  document.body.classList.toggle('scribe-mode', !partnerOn || boardMode === 'scribe')
}
function setMode(m: BoardMode): void {
  if (m === 'partner' && !partnerOn) {
    log('no thinking partner on this service: "Board, …" goes to the scribe')
    return paintMode()
  }
  boardMode = m
  localStorage.setItem('rb-board-mode', m)
  if (m === 'scribe') chips.clear()
  paintMode()
  log(m === 'partner' ? 'partner mode: "Board, …" thinks with you' : 'scribe mode: "Board, …" just takes notes')
}
modeSel.addEventListener('change', () => setMode(modeSel.value as BoardMode))
paintMode()
const proactiveBox = $<HTMLInputElement>('proactive')
proactiveBox.checked = localStorage.getItem('rb-proactive') !== 'off'
proactiveBox.addEventListener('change', () => localStorage.setItem('rb-proactive', proactiveBox.checked ? 'on' : 'off'))

const brain = new Brain(store, {
  partner: {
    on: () => partnerOn && boardMode === 'partner',
    proactive: () => proactiveBox.checked,
    chips: () => chips.list.length,
    deck: () => deckText(deck, store.board),
    stream: (pause, visual) =>
      new PartnerStream({ session, suggest: (t, options) => void chips.add(t, options), card: (p) => requestCard(p), log }, { pause, visual }),
    pick: (said) => chips.pick(said),
  },
  view: () => view,
  voice: () => theme().voice ?? '',
  run: runInstant,
  card: (prompt) => requestCard(prompt),
  offer: (text) => void chips.add(text, []),
  log,
  busy: (on) => {
    statusState.busy = on
    paintStatus()
  },
})

// ── slides (slice 6) ──────────────────────────────────────────────────

/** Re-picture the open slide once the board goes still, for its sidebar thumbnail. */
function shootSoon(): void {
  camera.whenStill(() => session.repicture())
}

session.onChange((e) => {
  if (e === 'opened') {
    chips.clear() // suggestions were about the slide that was open
    typed.stop() // a demo or pasted lines stop at the slide they started on
    camera.cancel()
    select(null)
    // An empty slide opens on the map, not on whichever page the last one was left on.
    const b = store.board
    if (view !== 'map' && !b.items.length && !b.categories.length && !b.shapes.length && !b.cards.length) setView('map')
    map.frame(250, performance.now() + 1000) // the camera goes straight to the new board
  }
  paintPages()
})

/** Go to a slide: a board in place, or a picture from an older version over it. */
const goTo = (id: string): void => void session.open(id)

/** A new, empty slide after this one, opened. From a label: titled with it, and the label opens it. */
function newSlide(title = 'New slide', fromRef?: string): void {
  const r = session.add(title, fromRef)
  if (r.error) log(r.error)
  log(`slide ${pageNumber(deck, r.page.id)}: ${title}`)
}

function renameSlide(id: string): void {
  const p = pageOf(deck, id)
  if (!p) return
  if (p.board) goTo(id) // renaming the open slide can be undone
  const t = window.prompt('Slide title', pageTitle(p))?.trim()
  if (!t) return
  const r = session.rename(id, t)
  if (!r.ok) log(r.error ?? 'could not rename')
}

function deleteSlide(id: string): void {
  const p = pageOf(deck, id)
  if (!p) return
  if (!window.confirm(`Delete slide ${pageNumber(deck, id)}, "${pageTitle(p)}"? This can't be undone.`)) return
  if (!session.remove(id).ok) log("that's the only slide: use More → Clear this slide instead")
}

// ── the slide sidebar ─────────────────────────────────────────────────

/** A picture-only slide (from before slides were boards), shown where the board is. */
let pictured: string | null = null
function paintPicture(): void {
  const el = $('picture')
  const p = session.shownPicture
  el.hidden = !p
  const key = p ? `${p.id} ${deck.theme?.name ?? ''}` : null
  if (!p || key === pictured) return void (pictured = key)
  pictured = key
  el.querySelector('p')!.textContent = `Slide ${pageNumber(deck, p.id)} is a picture saved by an older version: it can be presented, not edited.`
  el.querySelector('img')!.src = slideImage({ svg: themedSvg(p.shots[0].svg, deck.theme) })
}

const pagesEl = $('pages')
let dragging: string | null = null
function paintPages(): void {
  paintPicture()
  $('slides').classList.toggle('on', !pagesEl.hidden)
  $('pages-count').textContent = String(deck.pages.length)
  $('pages-list').replaceChildren(
    ...deck.pages.map((p, i) => {
      const li = document.createElement('li')
      li.draggable = true
      li.dataset.id = p.id
      li.classList.toggle('on', p.id === session.shown)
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
        const from = dragging
        dragging = null
        session.move(from, deck.pages.findIndex((x) => x.id === p.id))
      }
      return li
    }),
  )
  pagesEl.querySelector('li.on')?.scrollIntoView({ block: 'nearest' })
}

/** The whole deck, with the open slide pictured as it is now. */
const slidesNow = () => session.slides()
const deckTitle = () => session.title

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
  saved.sidebar = !pagesEl.hidden
  paintPages()
  cards.position()
  map.setRoom(cards.room())
})
if (!saved.sidebar) pagesEl.hidden = true
$('present').addEventListener('click', () => presentDeck(session.shownIndex()))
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
$('save-deck').addEventListener('click', () => {
  download(deckFileName(deckTitle()), new Blob([deckFile(deck, store.board)], { type: 'application/json' }))
  log(`deck saved as a ${DECK_FILE} file`)
})
$('open-deck').addEventListener('click', () => $('deck-file').click())
$('deck-file').addEventListener('change', async () => {
  const input = $<HTMLInputElement>('deck-file')
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  let opened
  try {
    opened = readDeckFile(await f.text())
  } catch (e) {
    log(e instanceof Error ? e.message : String(e))
    return
  }
  const n = opened.pages.length
  const ask = `Open “${pageTitle(opened.pages[0])}” (${n} slide${n === 1 ? '' : 's'})?\n\nIt replaces the deck in this browser. Save this one first if you want to keep it.`
  if (!confirm(ask)) return
  typed.stop()
  if (saved.replace(opened)) location.reload()
})
store.subscribe((board, reason) => {
  templateSel.value = board.template
  if (reason !== 'load') shootSoon()
  // The sidebar shows titles: keep the open one's current.
  const li = pagesEl.querySelector('li.on .t')
  if (li && li.textContent !== board.title) li.textContent = board.title
})
session.save()
if (!session.current.shots.length) shootSoon()
paintPages()

// ── right-click a label: a new slide from it (slice 10) ───────────────

/** The label under the pointer: an item, a heading or a canvas shape (not the title: that's this slide). */
function labelAt(target: EventTarget | null): Label | null {
  const key = (target as Element | null)?.closest?.('[data-key]')?.getAttribute('data-key')
  return key ? labelOf(store.board, key) : null
}

const menu = $('ctx')
function closeMenu(): void {
  menu.hidden = true
}
/** Undoing what was dragged on the map: one label, or all of them (slice 15). */
function tidyEntries(l: Label | null): [string, () => void][] {
  const shape = TEMPLATES[store.board.template].shape
  const pins = store.board.pins[shape]
  if (view !== 'map' || !pins || !isFree(shape)) return []
  return [
    ...(l && pins[l.ref] ? [['Put it back', () => arrange({ kind: 'pin', ref: l.ref, shape, pin: null })] as [string, () => void]] : []),
    ['Tidy the map', () => arrange({ kind: 'tidy', shape })],
  ]
}
function openMenu(x: number, y: number, l: Label | null): void {
  const to = l?.link ? pageOf(deck, l.link) : undefined
  const entries: [string, () => void][] = to
    ? [
        [`Go to slide ${pageNumber(deck, to.id)}: ${pageTitle(to)}`, () => goTo(to.id)],
        ['Unlink', () => void store.apply({ kind: 'pagelink', ref: l!.ref, page: null }, 'person')],
      ]
    : l
      ? [[`New slide: "${l.text}"`, () => newSlide(l.text, l.ref)]]
      : []
  entries.push(...tidyEntries(l))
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
    if (!l && !tidyEntries(null).length) return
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

// ── the Icons switch (slice 13) ───────────────────────────────────────

const iconsBtn = $<HTMLButtonElement>('icons')
function setIcons(on: boolean): void {
  iconsOn = on
  localStorage.setItem('rb-icons', on ? 'on' : 'off')
  map.setIcons(on)
  canvas.setIcons(on)
  iconsBtn.classList.toggle('on', on)
  iconsBtn.setAttribute('aria-pressed', String(on))
  redraw()
  shootSoon()
}
iconsBtn.addEventListener('click', () => setIcons(!iconsOn))
iconsBtn.classList.toggle('on', iconsOn)
iconsBtn.setAttribute('aria-pressed', String(iconsOn))

// ── the Style menu ────────────────────────────────────────────────────

const styleSel = $<HTMLSelectElement>('style')
function paintStyleSel(): void {
  const cur = theme().name
  styleSel.replaceChildren(
    ...styles.all().map((t) => new Option(`Style: ${t.name}`, t.name, false, t.name === cur)),
    ...(styles.all().some((t) => t.name === cur) ? [] : [new Option(`Style: ${cur}`, cur, false, true)]),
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
  session.setTheme(deckTheme(t))
  setLines(linesFor(t.look))
  setHeadings(headingsFor(t.look))
  wearStyle()
  paintStyleSel()
  await fontsOf(t)
  redraw()
  shootSoon()
  log(`style: ${t.name}`)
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
    void setStyle(styles.withVoice(t, voice))
    return
  }
  if (v === '@export') {
    const t = theme()
    download(styleFileName(t), new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' }))
    return
  }
  const t = styles.byName(v)
  if (t) void setStyle(t)
})

$<HTMLInputElement>('style-file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  let t: Theme
  try {
    t = await styles.import(f.name, await f.text(), log)
  } catch (err) {
    return log((err as Error).message)
  }
  await setStyle(t)
})
paintStyleSel()
if (deck.theme?.fontFiles?.length) void fontsOf(deck.theme).then(redraw)

// ── cards ─────────────────────────────────────────────────────────────

/** Cards float over the map and the canvas; only the list has no room for one. */
const cardLife = new Cards(store, (prompt) => makeCard(prompt, forCards(deck.theme)), () => view === 'list' && setView('map'), session)
function requestCard(prompt: string): void {
  void cardLife.request(prompt)
}
cards.onPlace = (id, x, y, w, h) => cardLife.move(id, x, y, w, h)
cards.onClose = (id) => cardLife.close(id)
cards.onRetry = (id) => void cardLife.retry(id)

const cardBox = new CardBox($<HTMLDialogElement>('card-box'), {
  ask: requestCard,
  library: cardLibrary,
  use: (name, file) =>
    void cardFile(file)
      .then((html) => cardLife.fromLibrary(name, html))
      .catch((e: Error) => log(e.message)),
})
$('card').addEventListener('click', () => void cardBox.open())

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
  brain.talking(p)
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

const typed = new TypedLines({
  store,
  hear: (p, source) => brain.hear(p, source),
  said: (text) => {
    lines.push(text)
    paintTranscript()
  },
  selected: () => selected,
  view: () => view,
  log,
})
const runLine = (line: string, who: Actor) => typed.line(line, who)

$('input').addEventListener('submit', (e) => {
  e.preventDefault()
  const input = $<HTMLInputElement>('line')
  const text = input.value
  input.value = ''
  typed.lines(text, actor())
})
$('line').addEventListener('paste', (e) => {
  const text = (e as ClipboardEvent).clipboardData?.getData('text') ?? ''
  if (!text.includes('\n')) return
  e.preventDefault()
  typed.lines(text, actor() === 'model' ? 'model' : 'person')
})

// ── buttons and keys ──────────────────────────────────────────────────

$('view-map').addEventListener('click', () => setView('map'))
$('view-list').addEventListener('click', () => setView('list'))
$('view-canvas').addEventListener('click', () => setView('canvas'))
$('undo').addEventListener('click', () => session.undo())
$('redo').addEventListener('click', () => store.redo())
$('clear').addEventListener('click', () => {
  typed.stop()
  store.reset(freshBoard())
})
$('demo').addEventListener('click', () => {
  typed.stop()
  store.reset(freshBoard())
  setView('map')
  typed.stream(DEMO_LINES, 1400)
})
$('stress').addEventListener('click', () => {
  typed.stop()
  store.reset(freshBoard())
  setView('map')
  perf.start()
  typed.stream(stressLines(50), 300, () => perf.stopWhenIdle())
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
  const typing = (e.target as HTMLElement).closest('input, select, textarea, dialog')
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
  if (k === 'z') session.undo()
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
  cards.position()
  map.setRoom(cards.room())
})

// ── service status ────────────────────────────────────────────────────

async function poll(): Promise<void> {
  const h = await health()
  if (!h) {
    statusState.stt = 'service not running'
    statusState.model = 'offline (type to add)'
    partnerOn = false
    paintMode()
  } else {
    statusState.stt = h.stt.ready ? `ready (${h.stt.model})` : h.stt.error ? `error: ${h.stt.error}` : 'loading…'
    statusState.model = `${h.model.provider} ${h.model.board}${h.model.partner ? ` + partner ${h.model.partner}` : ''}`
    if (h.model.partner && boardMode === 'scribe') statusState.model += ' (scribe mode)'
    partnerOn = !!h.model.partner
    paintMode()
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
  if (view !== 'list') cards.position()
  meter.style.width = `${Math.min(100, listener.level * 140).toFixed(0)}%`
  if (perf.on && perf.waiting && map.queue.length === 0) {
    perf.on = false
    perf.report()
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

// Handy for testing from the console.
;(window as unknown as { rb: unknown }).rb = { store, session, camera, styles, map, canvas, list, brain, chips, listener, typed, stream: (ls: string[], gap: number) => typed.stream(ls, gap), setView, runLine, deck, goTo, newSlide, setStyle, allStyles: () => styles.all(), deckHtml: () => deckHtml(deckTitle(), slidesNow(), deck.theme), pptx: async () => { const m = await import('./pptx'); return m.pptxDeck(deckTitle(), slidesNow(), m.browserRasterize, theme()) } }
