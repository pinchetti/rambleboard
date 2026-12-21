/** Slice 13: post-it headings, background patterns, the circuit (Cyberpunk) look, the Icons switch. Spec: docs/visuals.spec.md */
import { BUILT_IN, DEFAULT_THEME, backdropCss, themeVars, validTheme } from '../src/theme'
import { connector, linesFor, postIt, NOTE_COLOURS, roughEllipse, roughRect, setLines } from '../src/rough'
import { iconHeading, iconize } from '../src/iconWords'
import { classify } from '../src/commands'

const byName = (n: string) => BUILT_IN.find((t) => t.name === n)!
const nums = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]))
const pts = (d: string) => [...d.matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])])
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

afterEach(() => setLines('hand'))

describe('post-it headings (REQ-001, REQ-002)', () => {
  it('are a narrow strip, filled, slightly tilted, with a curled corner, the same each time', () => {
    const a = postIt(160, 42, 99), b = postIt(160, 42, 99)
    expect(a).toEqual(b)
    expect(Math.abs(a.angle), 'tilt').toBeLessThanOrEqual(2.5)
    const xs = pts(a.paper).map((p) => p[0]), ys = pts(a.paper).map((p) => p[1])
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys)
    expect(w / h, 'a strip, not a square').toBeGreaterThanOrEqual(2)
    expect(a.curl, 'the curled corner').toMatch(/^M /)
    // The curl sits at the bottom right.
    const c = pts(a.curl)
    expect(Math.min(...c.map((p) => p[0]))).toBeGreaterThan(Math.min(...xs) + w / 2)
    expect(Math.min(...c.map((p) => p[1]))).toBeGreaterThan(Math.min(...ys) + h / 3)
  })

  it('tilt differently for different headings', () => {
    const angles = new Set([1, 2, 3, 4, 5, 6].map((s) => postIt(160, 42, s).angle.toFixed(2)))
    expect(angles.size).toBeGreaterThan(3)
  })

  it('come in at least four colours, so SWOT is four notes', () => {
    expect(new Set(NOTE_COLOURS).size).toBeGreaterThanOrEqual(4)
    // Pale enough for dark text: each channel well up.
    for (const c of NOTE_COLOURS) expect(Math.min(...rgb(c)), c).toBeGreaterThan(150)
  })
})

describe('background patterns (REQ-005, REQ-006)', () => {
  const uri = (css: string) => decodeURIComponent(/url\("data:image\/svg\+xml,([^"]+)"\)/.exec(css)?.[1] ?? '')
  const fills = (svg: string) => [...svg.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase())
  const near = (a: string, b: string) => rgb(a).every((v, i) => Math.abs(v - rgb(b)[i]) <= 10)

  it.each(['Rambleboard', 'Clean', 'Chalkboard'])('%s gets a two-shade pattern close to its paper', (n) => {
    const t = byName(n)
    const css = backdropCss(t)
    expect(css).toContain('main')
    expect(css).toContain('.frame')
    const shades = new Set(fills(uri(css)))
    expect(shades.size, 'two shades').toBeGreaterThanOrEqual(2)
    for (const s of shades) expect(near(s, t.colors.paper), `${s} vs paper ${t.colors.paper}`).toBe(true)
  })

  it('patterns differ between styles', () => {
    const a = uri(backdropCss(byName('Rambleboard'))), b = uri(backdropCss(byName('Clean'))), c = uri(backdropCss(byName('Chalkboard')))
    expect(new Set([a.replace(/#[0-9a-f]{6}/gi, ''), b.replace(/#[0-9a-f]{6}/gi, ''), c.replace(/#[0-9a-f]{6}/gi, '')]).size).toBe(3)
  })

  it('an imported style gets blobs in its own paper colour; the default style gets one too', () => {
    const t = validTheme({ name: 'Imported', colors: { paper: '#f2efe9' } })!
    const shades = fills(uri(backdropCss(t)))
    expect(shades.length).toBeGreaterThan(0)
    for (const s of shades) expect(near(s, '#f2efe9')).toBe(true)
    expect(backdropCss(DEFAULT_THEME)).toContain('data:image/svg+xml')
  })

  it('leaves the leather notebook alone (it has its ruled page)', () => {
    expect(backdropCss(byName('Leather notebook'))).toBe('')
  })

  it('a style file can choose a pattern or none; nonsense falls back', () => {
    expect(validTheme({ name: 'X', look: { pattern: 'facets' } })!.look).toEqual({ pattern: 'facets' })
    expect(backdropCss(validTheme({ name: 'X', look: { pattern: 'none' } })!)).toBe('')
    expect(validTheme({ name: 'X', look: { pattern: 'url(evil)' } })!.look).toBeUndefined()
  })
})

describe('Cyberpunk is a computer, not a sketchbook (REQ-007..REQ-010)', () => {
  const cyber = byName('Cyberpunk')

  it('is a circuit look on a very dark blue, with a skyline and its own pixel font', () => {
    expect(cyber.look).toMatchObject({ glow: true, circuit: true, pattern: 'skyline' })
    const [r, g, b] = rgb(cyber.colors.paper)
    expect(b, 'blue').toBeGreaterThan(r)
    expect(b).toBeGreaterThan(g)
    expect(r + g + b, 'very dark').toBeLessThan(90)
    expect(cyber.fonts.labels).toMatch(/^'Rambleboard Pixel'/)
    expect(cyber.fonts.headings).toMatch(/^'Rambleboard Pixel'/)
    expect(cyber.fonts.labels).toMatch(/monospace$/)
    expect(cyber.fontFiles?.some((f) => f.family === 'Rambleboard Pixel' && f.src.startsWith('data:font/'))).toBe(true)
    expect(validTheme(cyber), 'survives being saved as a file').toEqual(cyber)
  })

  it('draws boxes as exact chamfered rectangles, the same whatever the seed', () => {
    setLines('circuit')
    const a = roughRect(0, 0, 200, 40, 1), b = roughRect(0, 0, 200, 40, 777)
    expect(a).toBe(b)
    for (const [x, y] of pts(a)) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(200)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(40)
    }
    // Chamfered: no point sits exactly on a corner.
    expect(pts(a).some(([x, y]) => (x === 0 || x === 200) && (y === 0 || y === 40))).toBe(false)
  })

  it('draws ovals as exact closed ellipses', () => {
    setLines('circuit')
    const p = pts(roughEllipse(0, 0, 100, 40, 5))
    for (const [x, y] of p) expect((x / 100) ** 2 + (y / 40) ** 2).toBeCloseTo(1, 1)
    expect(Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]), 'closed, no overshoot').toBeLessThan(0.5)
  })

  it('routes connectors like circuit traces: straight runs and small 90° corners', () => {
    setLines('circuit')
    const d = connector(0, 0, 300, 120)
    expect(d).not.toMatch(/[CQ]/)
    // Walk the path: every L is horizontal or vertical; every A has a small radius.
    const cmds = [...d.matchAll(/([MLA])([^MLA]*)/g)].map((m) => [m[1], nums(m[2])] as const)
    let at = [0, 0]
    for (const [c, n] of cmds) {
      if (c === 'M') at = [n[0], n[1]]
      if (c === 'L') {
        expect(n[0] === at[0] || n[1] === at[1], `L ${n} from ${at} is not straight across or down`).toBe(true)
        at = [n[0], n[1]]
      }
      if (c === 'A') {
        expect(n[0]).toBeLessThanOrEqual(8)
        expect(n[1]).toBeLessThanOrEqual(8)
        at = [n[5], n[6]]
      }
    }
    expect(at).toEqual([300, 120])
    expect(cmds.filter(([c]) => c === 'A').length, 'two corners').toBe(2)
  })

  it('runs a level connector as one straight line', () => {
    setLines('circuit')
    expect(connector(0, 50, 200, 50)).toBe('M 0.0 50.0 L 200.0 50.0')
  })

  it('leaves the hand-drawn styles their curves', () => {
    expect(connector(0, 0, 300, 120)).toMatch(/ C /)
  })

  it('puts pads on map connectors and keeps windows faint', () => {
    expect(themeVars(cyber)).toContain('marker-start:url(#rb-via)')
    const svg = decodeURIComponent(/url\("data:image\/svg\+xml,([^"]+)"\)/.exec(backdropCss(cyber))?.[1] ?? '')
    const op = [...svg.matchAll(/opacity="([\d.]+)"/g)].map((m) => Number(m[1]))
    expect(op.length, 'lit windows').toBeGreaterThan(5)
    for (const o of op) expect(o).toBeLessThanOrEqual(0.35)
    // Two depths of building, both close to the paper.
    expect(svg.match(/class="far"/g)?.length ?? 0).toBeGreaterThan(0)
    expect(svg.match(/class="near"/g)?.length ?? 0).toBeGreaterThan(0)
    expect(backdropCss(cyber), 'the same each time').toBe(backdropCss(cyber))
  })
})

describe('icons instead of words (REQ-012, REQ-014)', () => {
  it('turns happy and sad paths into faces', () => {
    expect(iconize('happy path')).toBe('😊')
    expect(iconize('Sad path')).toBe('😠')
    expect(iconize('the unhappy path')).toBe('the 😠')
  })

  it('matches whole words, plurals and the longest phrase first', () => {
    expect(iconize('email the clients')).toBe('📧 the 🧑‍💼')
    expect(iconize('costume party')).toBe('costume 🎉')
    expect(iconize('Ideas')).toBe('💡')
    expect(iconize('nothing to see')).toBe('nothing to see')
  })

  it('keeps the word after the icon on headings', () => {
    expect(iconHeading('Strengths')).toBe('💪 Strengths')
    expect(iconHeading('Weaknesses')).toMatch(/^\S+ Weaknesses$/)
    expect(iconHeading('Opportunities')).toMatch(/^\S+ Opportunities$/)
    expect(iconHeading('Threats')).toMatch(/^\S+ Threats$/)
    expect(iconHeading('Pros')).toBe('👍 Pros')
    expect(iconHeading('Cons')).toBe('👎 Cons')
    expect(iconHeading('Misc')).toBe('Misc')
  })
})

describe('the Icons switch by voice (REQ-011)', () => {
  it.each([
    ['Board, icons on', true],
    ['Board, show icons', true],
    ['Board, icons off', false],
    ['Board, words', false],
    ['Board, show words', false],
  ])('%s', (said, on) => {
    expect(classify(said)).toEqual({ kind: 'instant', cmd: { kind: 'icons', on } })
  })

  it('does not hear "icons" in ordinary talk', () => {
    expect(classify('we should use icons on the website').kind).toBe('content')
  })
})

describe('crisp boxes for the tidy styles (REQ-016)', () => {
  it('Clean is crisp, and a style file can ask for it', () => {
    expect(byName('Clean').look).toMatchObject({ crisp: true })
    expect(validTheme({ name: 'X', look: { crisp: true } })!.look).toEqual({ crisp: true })
    expect(linesFor({ crisp: true })).toBe('crisp')
    expect(linesFor({ crisp: true, circuit: true }), 'circuit wins').toBe('circuit')
  })

  it('draws boxes as exact rounded rectangles, the same whatever the seed', () => {
    setLines('crisp')
    const a = roughRect(0, 0, 200, 40, 1)
    expect(a).toBe(roughRect(0, 0, 200, 40, 999))
    expect(a, 'rounded corners').toMatch(/ A /)
    // Arc radii and flags are not points: keep only each arc's end point.
    for (const [x, y] of pts(a.replace(/A [\d.]+ [\d.]+ 0 0 1 /g, 'L '))) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(200)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(40)
    }
  })

  it('draws ovals as exact closed ellipses', () => {
    setLines('crisp')
    const p = pts(roughEllipse(0, 0, 100, 40, 5))
    for (const [x, y] of p) expect((x / 100) ** 2 + (y / 40) ** 2).toBeCloseTo(1, 1)
    expect(Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1])).toBeLessThan(0.5)
  })

  it('keeps smooth curved connectors (circuit traces are only for Cyberpunk)', () => {
    setLines('crisp')
    expect(connector(0, 0, 300, 120)).toMatch(/ C /)
  })
})
