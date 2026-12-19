import { emptyBoard, LineStream, Store, upgradeBoard } from './board'
import { DEMO_LINES, stressLines } from './demo'
import { ListView } from './list'
import { MindMapRenderer } from './render'
import { CanvasRenderer } from './canvasRender'
import { CardLayer } from './cards'
import { Brain, type View } from './brain'
import { Listener } from './listen'
import { cardFile, cardLibrary, health, makeCard, usage } from './api'
import { exportHtml, exportPng } from './exporter'
import { Cards } from './cardLife'
import { penStroke } from './pen'
import { TEMPLATES, type TemplateKey } from './templates'
import { deckHtml, slideImage, snapshot } from './slides'
import { download, esc, stamp } from './exporter'
import type { Instant } from './commands'
import type { Actor, Board } from './types'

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

const store = new Store(load())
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

/** A new, empty board that keeps the slides: one deck can span several boards in a session. */
function freshBoard(): Board {
  const b = emptyBoard()
  b.slides = store.board.slides
  b.nextSlide = store.board.nextSlide
  return b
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
  else if (cmd.kind === 'slide') saveSlide()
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

function saveSlide(): void {
  const v = view === 'canvas' ? 'canvas' : 'map'
  settle()
  const t = TEMPLATES[store.board.template]
  const title = v === 'canvas' ? `${store.board.title} · drawing` : t.key === 'mindmap' ? store.board.title : `${store.board.title} · ${t.name}`
  const r = store.apply({ kind: 'slide', slide: snapshot(v === 'canvas' ? canvasSvg : mapSvg, v, title, store.board) }, 'person')
  if (r.created) log(`saved slide ${store.board.slides.length}`)
}

const strip = $('strip')
function paintSlides(): void {
  const slides = store.board.slides
  $('slides').textContent = slides.length ? `Slides (${slides.length})` : 'Slides'
  $('strip-count').textContent = slides.length ? `${slides.length}` : 'none yet: press S to save the current view'
  if (strip.hidden) return
  $('strip-list').replaceChildren(
    ...slides.map((s, i) => {
      const li = document.createElement('li')
      li.innerHTML = `<img alt="" src="${slideImage(s)}"><span class="n">${i + 1}</span><button class="t" title="Rename">${esc(s.title)}</button><button class="x" title="Delete slide">×</button>`
      li.querySelector<HTMLButtonElement>('.t')!.onclick = () => {
        const t = window.prompt('Slide title', s.title)
        if (t?.trim()) store.apply({ kind: 'slidetitle', ref: s.id, title: t.trim() }, 'person')
      }
      li.querySelector<HTMLButtonElement>('.x')!.onclick = () => store.applyLine(`remove ${s.id}`, 'person')
      li.querySelector('img')!.onclick = () => presentDeck(i)
      return li
    }),
  )
}
function presentDeck(at = 0): void {
  if (!store.board.slides.length) return log('no slides yet: press S to save the current view')
  const url = URL.createObjectURL(new Blob([deckHtml(store.board.title, store.board.slides)], { type: 'text/html' }))
  window.open(`${url}#s${at + 1}`, '_blank')
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
$('slide').addEventListener('click', saveSlide)
$('slides').addEventListener('click', () => {
  strip.hidden = !strip.hidden
  paintSlides()
})
$('strip-close').addEventListener('click', () => (strip.hidden = true))
$('present').addEventListener('click', () => presentDeck())
$('export-deck').addEventListener('click', () => {
  if (!store.board.slides.length) return log('no slides yet: press S to save the current view')
  download(`rambleboard-deck-${stamp()}.html`, new Blob([deckHtml(store.board.title, store.board.slides)], { type: 'text/html' }))
})
$('export-pptx').addEventListener('click', async () => {
  const slides = store.board.slides
  if (!slides.length) return log('no slides yet: press S to save the current view')
  const btn = $('export-pptx') as HTMLButtonElement
  btn.disabled = true
  log(`making PowerPoint (${slides.length} slide${slides.length === 1 ? '' : 's'})…`)
  try {
    const { pptxDeck, browserRasterize } = await import('./pptx')
    const data = await pptxDeck(store.board.title, slides, browserRasterize)
    download(`rambleboard-deck-${stamp()}.pptx`, new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }))
    log('PowerPoint saved')
  } catch (e) {
    log(`PowerPoint failed: ${e instanceof Error ? e.message : e}`)
  } finally {
    btn.disabled = false
  }
})
store.subscribe((board) => {
  templateSel.value = board.template
  paintSlides()
})
paintSlides()

// ── cards ─────────────────────────────────────────────────────────────

const cardLife = new Cards(store, makeCard, () => setView('canvas'))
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
  exportPng(target, view === 'canvas' ? 'canvas' : 'map').catch((e) => log((e as Error).message))
})
$('export-html').addEventListener('click', () => exportHtml(store.board, mapSvg, canvasSvg))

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
  else if (k === 's' || k === 'S') saveSlide()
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
;(window as unknown as { rb: unknown }).rb = { store, map, canvas, list, brain, listener, stream, setView, runLine, deck: () => deckHtml(store.board.title, store.board.slides), pptx: async () => { const m = await import('./pptx'); return m.pptxDeck(store.board.title, store.board.slides, m.browserRasterize) } }
