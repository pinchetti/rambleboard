import { LineStream, Store } from '../src/board'
import { boardText } from '../src/boardText'
import { classify } from '../src/commands'
import { describe as describeShape, ready, speechFor } from '../src/fusion'
import { parseOp } from '../src/parse'
import { recognize, type Pt } from '../src/recognize'

function rectPts(x: number, y: number, w: number, h: number, wobble = 2): Pt[] {
  const pts: Pt[] = []
  const j = (i: number) => Math.sin(i * 1.7) * wobble
  for (let i = 0; i <= 20; i++) pts.push({ x: x + (w * i) / 20, y: y + j(i) })
  for (let i = 0; i <= 10; i++) pts.push({ x: x + w + j(i), y: y + (h * i) / 10 })
  for (let i = 0; i <= 20; i++) pts.push({ x: x + w - (w * i) / 20, y: y + h + j(i) })
  for (let i = 0; i <= 10; i++) pts.push({ x: x + j(i), y: y + h - (h * i) / 10 })
  return pts
}

function circlePts(cx: number, cy: number, rx: number, ry: number): Pt[] {
  const pts: Pt[] = []
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2 + 0.3
    pts.push({ x: cx + Math.cos(a) * rx * (1 + Math.sin(i) * 0.03), y: cy + Math.sin(a) * ry })
  }
  return pts
}

describe('recognize', () => {
  it('sees a wobbly rectangle as a box', () => {
    expect(recognize(rectPts(100, 100, 220, 90)).kind).toBe('box')
  })
  it('sees an ellipse as a circle', () => {
    expect(recognize(circlePts(300, 300, 120, 70)).kind).toBe('circle')
  })
  it('sees a straight stroke as an arrow from start to end', () => {
    const r = recognize([{ x: 0, y: 0 }, { x: 50, y: 4 }, { x: 100, y: 8 }, { x: 200, y: 10 }])
    expect(r).toEqual({ kind: 'arrow', from: { x: 0, y: 0 }, to: { x: 200, y: 10 } })
  })
  it('treats a tiny stroke as a tap', () => {
    expect(recognize([{ x: 5, y: 5 }, { x: 7, y: 6 }]).kind).toBe('tap')
  })
  it('keeps a squiggle as freeform', () => {
    const pts: Pt[] = []
    for (let i = 0; i < 40; i++) pts.push({ x: i * 8, y: Math.sin(i / 2) * 60 })
    expect(recognize(pts).kind).toBe('freeform')
  })
})

describe('classify speech', () => {
  it('runs instant commands with the wake word', () => {
    expect(classify('Board, undo that.')).toEqual({ kind: 'instant', cmd: { kind: 'undo' } })
    expect(classify('Bored, switch to the list')).toEqual({ kind: 'instant', cmd: { kind: 'view', view: 'list' } })
    expect(classify('board show the canvas')).toEqual({ kind: 'instant', cmd: { kind: 'view', view: 'canvas' } })
  })
  it('allows a few short commands without the wake word', () => {
    expect(classify('Tick that.')).toEqual({ kind: 'instant', cmd: { kind: 'tick' } })
    expect(classify('Undo')).toEqual({ kind: 'instant', cmd: { kind: 'undo' } })
  })
  it('routes "show me" to a card', () => {
    expect(classify('Board, show me how a context window fills up.')).toEqual({ kind: 'card', prompt: 'how a context window fills up' })
  })
  it('routes other wake-word phrases to the model as instructions', () => {
    expect(classify('Board, group those under admin.')).toEqual({ kind: 'directed', instruction: 'group those under admin.' })
  })
  it('treats everything else as content', () => {
    expect(classify('I always undo my own work')).toEqual({ kind: 'content', text: 'I always undo my own work' })
  })
})

describe('canvas operations', () => {
  it('parses node, label and link lines', () => {
    expect(parseOp('node #new1 "Claude" icon=model near S2')).toEqual({ ok: true, op: { kind: 'node', text: 'Claude', icon: 'model', alias: '#new1', near: 'S2' } })
    expect(parseOp('label s4 "Users" icon=users')).toEqual({ ok: true, op: { kind: 'label', ref: 'S4', text: 'Users', icon: 'users' } })
    expect(parseOp('link S1 -> S2 "reads"')).toEqual({ ok: true, op: { kind: 'link', from: 'S1', to: 'S2', label: 'reads' } })
    expect(parseOp('link S1 S2').ok).toBe(false)
  })

  it('builds a small architecture from a streamed reply, with aliases and no overlaps', () => {
    const s = new Store()
    const ls = new LineStream(s)
    ls.push('node #new1 "Claude" icon=model\nnode #new2 "Your files" icon=folder near #new1\n')
    ls.push('node #new3 "Website" icon=website near #new1\nlink #new1 -> #new2 "reads"\nlink #new1 -> #new3 "writes to"\n')
    ls.end()
    expect(ls.errors).toEqual([])
    expect(s.board.shapes.map((x) => x.label)).toEqual(['Claude', 'Your files', 'Website'])
    expect(s.board.links.map((l) => `${l.from}>${l.to}:${l.label}`)).toEqual(['S1>S2:reads', 'S1>S3:writes to'])
    const [a, b, c] = s.board.shapes
    const apart = (p: typeof a, q: typeof a) => p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y
    expect(apart(a, b) && apart(a, c) && apart(b, c)).toBe(true)
  })

  it('does not draw the same component twice, but lets later lines link to it', () => {
    const s = new Store()
    s.applyLine('node "Claude" icon=model', 'model')
    const ls = new LineStream(s)
    ls.push('node #new1 "claude"\nnode #new2 "Email" icon=email\nlink #new1 -> #new2\n')
    expect(s.board.shapes).toHaveLength(2)
    expect(s.board.links[0]).toMatchObject({ from: 'S1', to: 'S2' })
  })

  it('labels a drawn shape and ignores unknown icons', () => {
    const s = new Store()
    s.apply({ kind: 'shape', shape: { kind: 'box', x: 100, y: 100, w: 200, h: 80 } }, 'person')
    s.applyLine('label S1 "Users" icon=unicorn', 'model')
    expect(s.board.shapes[0]).toMatchObject({ label: 'Users', icon: undefined })
  })

  it('only people draw, move and remove; removing a shape removes its links', () => {
    const s = new Store()
    expect(s.apply({ kind: 'shape', shape: { kind: 'box', x: 0, y: 0, w: 10, h: 10 } }, 'model').ok).toBe(false)
    s.applyLine('node "A"', 'model')
    s.applyLine('node "B"', 'model')
    s.applyLine('link S1 -> S2', 'model')
    expect(s.applyLine('remove S1', 'model').ok).toBe(false)
    expect(s.apply({ kind: 'place', ref: 'S1', x: 5, y: 5 }, 'model').ok).toBe(false)
    s.applyLine('remove S1', 'person')
    expect(s.board.links).toHaveLength(0)
    expect(s.applyLine('label S1 "x"', 'model').error).toBe('label: stale: S1 was removed')
  })

  it('creates and fills cards', () => {
    const s = new Store()
    const r = s.apply({ kind: 'card', card: { prompt: 'p', status: 'generating', html: '', x: 0, y: 0, w: 640, h: 400 } }, 'person')
    expect(r.created).toBe('C1')
    s.apply({ kind: 'cardset', ref: 'C1', status: 'ready', html: '<html></html>' }, 'person')
    expect(s.board.cards[0]).toMatchObject({ status: 'ready', html: '<html></html>' })
  })
})

describe('boardText', () => {
  it('lists items with ids and categories, and the canvas', () => {
    const s = new Store()
    s.applyLine('add "Chasing invoices" in "Money"', 'model')
    s.applyLine('tick #1', 'model')
    s.applyLine('node "Claude" icon=model', 'model')
    const t = boardText(s.board)
    expect(t).toContain('#1 [Money] Chasing invoices (ticked)')
    expect(t).toMatch(/S1 box "Claude" icon=model at \d+,\d+/)
  })
})

describe('fusion window', () => {
  const said = [
    { text: 'and then if we add users over here', start: 9000, end: 11000 },
    { text: 'something much earlier', start: 1000, end: 2000 },
  ]
  it('matches speech from 3 s before to 4 s after the drawing', () => {
    expect(speechFor({ id: 'S1', at: 10000 }, said).map((s) => s.text)).toEqual(['and then if we add users over here'])
    expect(speechFor({ id: 'S1', at: 16000 }, said)).toEqual([])
  })
  it('is ready when speech arrives or the window closes', () => {
    expect(ready({ id: 'S2', at: 30000 }, said, 31000)).toBe(false)
    expect(ready({ id: 'S2', at: 30000 }, said, 34001)).toBe(true)
  })
  it('describes timing for the model', () => {
    expect(describeShape({ id: 'S1', at: 10000 }, 'box', said)).toContain('speech started -1.0 s')
  })
})

describe('card sandbox', () => {
  it('injects the CSP into any shape of HTML', async () => {
    const { sandboxed, CARD_CSP } = await import('../src/cards')
    for (const html of ['<!doctype html><html><head><title>x</title></head><body>hi</body></html>', '<html><body>hi</body></html>', '<p>hi</p>']) {
      const out = sandboxed(html)
      expect(out).toContain(CARD_CSP)
      expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('hi'))
    }
  })
})
