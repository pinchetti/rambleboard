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
import { CANVAS_H, CANVAS_W, freeSpot, overlaps, type Rect } from './geometry'
import { recognize } from './recognize'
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
/** The item "tick that" means: the last one added, changed or selected. */
let lastTouched: string | null = null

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
  if (key?.startsWith('#')) lastTouched = key
  map.select(key && !key.startsWith('S') ? key : null)
  canvas.select(key?.startsWith('S') ? key : null)
  if (view === 'list') list.render(store.board, selected)
}
map.onSelect = select
list.onSelect = select
canvas.onSelect = select
list.onTick = (id, ticked) => store.applyLine(`${ticked ? 'tick' : 'untick'} ${id}`, 'person')

let prevItems = new Map<string, string>()
store.subscribe((board, reason) => {
  const instant = reason !== 'op'
  map.render(board, instant)
  canvas.render(board, instant)
  cards.render(board)
  if (view === 'list') list.render(board, selected)
  // Track the most recently touched item for "tick that".
  for (const it of board.items) {
    const sig = `${it.text}|${it.ticked}`
    if (prevItems.get(it.id) !== sig && reason === 'op') lastTouched = it.id
  }
  prevItems = new Map(board.items.map((i) => [i.id, `${i.text}|${i.ticked}`]))
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(board))
  } catch {
    /* storage full or blocked: the board still works */
  }
})
map.render(store.board, true)
canvas.render(store.board, true)
cards.render(store.board)
prevItems = new Map(store.board.items.map((i) => [i.id, `${i.text}|${i.ticked}`]))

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
    const id = selected?.startsWith('#') ? selected : lastTouched
    if (id) store.applyLine(`${cmd.kind} ${id}`, 'person')
    else log('nothing to tick yet')
  } else if (cmd.kind === 'view') setView(cmd.view)
  else if (cmd.kind === 'stop') void setListen('off')
}

const brain = new Brain(store, {
  view: () => view,
  run: runInstant,
  card: (prompt) => void requestCard(prompt),
  log,
  busy: (on) => {
    statusState.busy = on
    paintStatus()
  },
})

// ── cards ─────────────────────────────────────────────────────────────

const CARD_W = 640, CARD_H = 400

function placeCard(prompt: string, status: 'generating' | 'ready', html = ''): string | undefined {
  const spot = cardSpot()
  const r = store.apply({ kind: 'card', card: { prompt, status, html, ...spot } }, 'person')
  setView('canvas')
  return r.created
}

/** Clear of everything if possible; else clear of other cards (over the diagram); else cascade. */
function cardSpot(): Rect {
  const { shapes, cards: cs } = store.board
  const clear = (r: Rect, against: Rect[]) => !against.some((t) => overlaps(r, t, 0))
  const a = freeSpot(CARD_W, CARD_H, [...shapes, ...cs])
  if (clear(a, [...shapes, ...cs])) return a
  const b = freeSpot(CARD_W, CARD_H, cs)
  if (clear(b, cs)) return b
  const last = cs[cs.length - 1]
  return {
    x: Math.min(CANVAS_W - CARD_W - 20, last.x + 48),
    y: Math.min(CANVAS_H - CARD_H - 20, last.y + 48),
    w: CARD_W,
    h: CARD_H,
  }
}

async function fillCard(id: string, prompt: string): Promise<void> {
  try {
    const html = await makeCard(prompt)
    store.apply({ kind: 'cardset', ref: id, status: 'ready', html }, 'person')
  } catch (e) {
    store.apply({ kind: 'cardset', ref: id, status: 'failed', error: (e as Error).message }, 'person')
  }
}

async function requestCard(prompt: string): Promise<void> {
  const id = placeCard(prompt, 'generating')
  if (id) await fillCard(id, prompt)
}

cards.onPlace = (id, x, y, w, h) => store.apply({ kind: 'place', ref: id, x, y, w, h }, 'person')
cards.onClose = (id) => store.applyLine(`remove ${id}`, 'person')
cards.onRetry = (id) => {
  const c = store.board.cards.find((x) => x.id === id)
  if (!c) return
  store.apply({ kind: 'cardset', ref: id, status: 'generating' }, 'person')
  void fillCard(id, c.prompt)
}

$('card').addEventListener('click', () => {
  const p = window.prompt('What should the card show? (e.g. "how a context window fills up")')
  if (p?.trim()) void requestCard(p.trim())
})

void cardLibrary().then((items) => {
  const sel = $<HTMLSelectElement>('library')
  for (const it of items) sel.append(new Option(it.name, it.file))
  sel.addEventListener('change', async () => {
    const file = sel.value
    sel.value = ''
    if (!file) return
    try {
      placeCard(items.find((i) => i.file === file)?.name ?? file, 'ready', await cardFile(file))
    } catch (e) {
      log((e as Error).message)
    }
  })
})

// ── drawing ───────────────────────────────────────────────────────────

canvas.onStroke = (pts, at) => {
  const s = recognize(pts)
  if (s.kind === 'tap') return
  if (s.kind === 'arrow') {
    const a = canvas.hit(s.from), b = canvas.hit(s.to)
    if (a && b && a.id !== b.id) {
      const r = store.applyLine(`link ${a.id} -> ${b.id}`, 'person')
      if (!r.ok) log(r.error ?? 'could not link')
      return
    }
    const x = Math.min(s.from.x, s.to.x), y = Math.min(s.from.y, s.to.y)
    const path = `M ${(s.from.x - x).toFixed(1)} ${(s.from.y - y).toFixed(1)} L ${(s.to.x - x).toFixed(1)} ${(s.to.y - y).toFixed(1)}`
    store.apply({ kind: 'shape', shape: { kind: 'freeform', x, y, w: Math.max(1, Math.abs(s.to.x - s.from.x)), h: Math.max(1, Math.abs(s.to.y - s.from.y)), path, drawnAt: at } }, 'person')
    return
  }
  const r = store.apply({ kind: 'shape', shape: { ...s, drawnAt: at } }, 'person')
  if (r.ok && r.created && (s.kind === 'box' || s.kind === 'circle')) brain.drew(r.created, s.kind, at)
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
  store.reset(emptyBoard())
})
$('demo').addEventListener('click', () => {
  streaming++
  store.reset(emptyBoard())
  setView('map')
  stream(DEMO_LINES, 1400)
})
$('stress').addEventListener('click', () => {
  streaming++
  store.reset(emptyBoard())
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
;(window as unknown as { rb: unknown }).rb = { store, map, canvas, list, brain, listener, stream, setView, runLine }
