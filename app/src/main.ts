import { emptyBoard, LineStream, Store } from './board'
import { DEMO_LINES, stressLines } from './demo'
import { ListView } from './list'
import { MindMapRenderer } from './render'
import type { Actor, Board } from './types'

const SAVE_KEY = 'rambleboard:board'
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

function load(): Board {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (raw) return JSON.parse(raw) as Board
  } catch {
    /* fall through to an empty board */
  }
  return emptyBoard()
}

const store = new Store(load())
const map = new MindMapRenderer($<HTMLElement>('board') as unknown as SVGSVGElement)
const list = new ListView($('list'))
let view: 'map' | 'list' = 'map'
let selected: string | null = null

// ── status line ───────────────────────────────────────────────────────

const logEl = $('log')
function log(msg: string): void {
  const d = document.createElement('div')
  d.textContent = msg
  logEl.append(d)
  while (logEl.childElementCount > 4) logEl.firstElementChild?.remove()
  window.setTimeout(() => d.remove(), 8000)
}

// ── state → screen ────────────────────────────────────────────────────

function select(key: string | null): void {
  selected = key
  map.select(key)
  if (view === 'list') list.render(store.board, selected)
}
map.onSelect = select
list.onSelect = select
list.onTick = (id, ticked) => store.applyLine(`${ticked ? 'tick' : 'untick'} ${id}`, 'person')

store.subscribe((board, reason) => {
  map.render(board, reason !== 'op')
  if (view === 'list') list.render(board, selected)
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(board))
  } catch {
    /* storage full or blocked: the board still works */
  }
})
map.render(store.board, true)

function setView(v: 'map' | 'list'): void {
  view = v
  $('list').hidden = v !== 'list'
  // Opacity, not visibility or display: text must stay measurable while the list is showing.
  $('board').classList.toggle('off', v !== 'map')
  $('view-map').classList.toggle('on', v === 'map')
  $('view-list').classList.toggle('on', v === 'list')
  if (v === 'list') list.render(store.board, selected)
}

// ── actions ───────────────────────────────────────────────────────────

const actor = (): Actor => ($<HTMLSelectElement>('actor').value as Actor) || 'person'

function selectedCategoryName(): string | undefined {
  if (!selected) return undefined
  const key = selected.startsWith('cat:') ? selected.slice(4) : store.board.items.find((i) => i.id === selected)?.category
  return store.board.categories.find((c) => c.key === key)?.name
}

function runLine(line: string, who: Actor): void {
  const r = store.applyLine(line, who, { loose: who === 'person', defaultCategory: selectedCategoryName() })
  if (!r.ok) log(`refused: ${line}  (${r.error})`)
}

function toggleTick(): void {
  const it = store.board.items.find((i) => i.id === selected)
  if (it) store.applyLine(`${it.ticked ? 'untick' : 'tick'} ${it.id}`, 'person')
}

function removeSelected(): void {
  if (selected && selected.startsWith('#')) store.applyLine(`remove ${selected}`, 'person')
}

let streaming = 0
/** Feed lines in as a model stream would, one every `gapMs`. */
function stream(lines: string[], gapMs: number, onDone?: () => void): void {
  const run = ++streaming
  const ls = new LineStream(store, 'model', (line, error) => log(`refused: ${line}  (${error})`))
  let i = 0
  const next = () => {
    if (run !== streaming) return
    if (i >= lines.length) {
      ls.end()
      onDone?.()
      return
    }
    ls.push(lines[i++] + '\n')
    window.setTimeout(next, gapMs)
  }
  next()
}

$('input').addEventListener('submit', (e) => {
  e.preventDefault()
  const input = $<HTMLInputElement>('line')
  const lines = input.value.split(/\r?\n/).filter((l) => l.trim())
  input.value = ''
  if (lines.length === 1) runLine(lines[0], actor())
  else if (actor() === 'model') stream(lines, 700)
  else for (const l of lines) runLine(l, 'person')
})
// Pasting several lines into a single-line input keeps only the first; catch the paste instead.
$('line').addEventListener('paste', (e) => {
  const text = (e as ClipboardEvent).clipboardData?.getData('text') ?? ''
  if (!text.includes('\n')) return
  e.preventDefault()
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  if (actor() === 'model') stream(lines, 700)
  else for (const l of lines) runLine(l, 'person')
})

$('view-map').addEventListener('click', () => setView('map'))
$('view-list').addEventListener('click', () => setView('list'))
$('undo').addEventListener('click', () => store.undo())
$('redo').addEventListener('click', () => store.redo())
$('clear').addEventListener('click', () => {
  streaming++
  store.reset(emptyBoard())
})
$('demo').addEventListener('click', () => {
  streaming++
  store.reset(emptyBoard())
  stream(DEMO_LINES, 1400)
})
$('stress').addEventListener('click', () => {
  streaming++
  store.reset(emptyBoard())
  perf.start()
  stream(stressLines(50), 300, () => perf.stopWhenIdle())
})
const reducedBox = $<HTMLInputElement>('reduced')
reducedBox.checked = window.matchMedia('(prefers-reduced-motion: reduce)').matches
map.reduced = reducedBox.checked
reducedBox.addEventListener('change', () => (map.reduced = reducedBox.checked))

window.addEventListener('keydown', (e) => {
  const typing = (e.target as HTMLElement).closest('input, select, textarea')
  if (typing) {
    if (e.key === 'Escape') (e.target as HTMLElement).blur()
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const k = e.key
  if (k === 'z') store.undo()
  else if (k === 'Z' || k === 'y') store.redo()
  else if (k === 't' || k === 'T') toggleTick()
  else if (k === 'l' || k === 'L') setView('list')
  else if (k === 'm' || k === 'M') setView('map')
  else if (k === 'Delete' || k === 'Backspace') removeSelected()
  else if (k === 'Escape') select(null)
  else if (k === '/') {
    e.preventDefault()
    $('line').focus()
  } else return
  e.preventDefault()
})
window.addEventListener('resize', () => map.resize())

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
    const long = f.filter((x) => x > 20).length
    const r = { frames: f.length, p50: q(0.5), p95: q(0.95), max: f[f.length - 1], over20ms: long }
    $('perf').textContent =
      `stress: ${r.frames} frames · p50 ${r.p50.toFixed(1)} ms · p95 ${r.p95.toFixed(1)} ms\n` +
      `max ${r.max.toFixed(1)} ms · frames over 20 ms: ${r.over20ms}`
    ;(window as unknown as { rbPerf: unknown }).rbPerf = r
  },
}

let last = performance.now()
function loop(now: number): void {
  const raw = now - last
  const dt = Math.min(100, raw)
  last = now
  if (perf.on) perf.frames.push(raw)
  map.frame(dt, now)
  if (perf.on && perf.waiting && map.queue.length === 0) {
    perf.on = false
    perf.report()
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

// Handy for testing from the console.
;(window as unknown as { rb: unknown }).rb = { store, map, list, stream }
