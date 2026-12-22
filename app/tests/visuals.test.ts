/** Slice 13: post-it headings, background patterns, the circuit (Cyberpunk) look, the Icons switch. Spec: docs/visuals.spec.md */
import { existsSync, readFileSync } from 'node:fs'
import { BUILT_IN, DEFAULT_THEME, backdropCss, themeVars, validTheme } from '../src/theme'
import { HIGHLIGHTERS, connector, headingsFor, highlightRing, linesFor, postIt, NOTE_COLOURS, roughEllipse, roughRect, setLines, speechBubble } from '../src/rough'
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

  it.each(['Rambleboard', 'Chalkboard'])('%s gets a two-shade pattern close to its paper', (n) => {
    const t = byName(n)
    const css = backdropCss(t)
    expect(css).toContain('main')
    expect(css).toContain('.frame')
    const shades = new Set(fills(uri(css)))
    expect(shades.size, 'two shades').toBeGreaterThanOrEqual(2)
    for (const s of shades) expect(near(s, t.colors.paper), `${s} vs paper ${t.colors.paper}`).toBe(true)
  })

  it('Clean is one plain colour', () => {
    expect(byName('Clean').look?.pattern).toBe('none')
    expect(backdropCss(byName('Clean'))).toBe('')
  })

  it('patterns differ between styles', () => {
    const a = uri(backdropCss(byName('Rambleboard'))), b = uri(backdropCss(validTheme({ name: 'Imported' })!)), c = uri(backdropCss(byName('Chalkboard')))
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

describe('each style draws its headings its own way (REQ-001, REQ-017..REQ-019)', () => {
  it('post-its only where asked (the Offload Clinic); highlighter for Leather; bubbles for Rambleboard; plain elsewhere', () => {
    expect(headingsFor({ heading: 'postit' })).toBe('postit')
    expect(headingsFor(byName('Leather notebook').look)).toBe('highlight')
    expect(headingsFor(DEFAULT_THEME.look)).toBe('bubble')
    for (const n of ['Clean', 'Cyberpunk']) expect(headingsFor(byName(n).look), n).toBe('plain')
    expect(headingsFor(byName('Chalkboard').look)).toBe('underline')
    expect(headingsFor(undefined), 'an imported style without a heading look').toBe('plain')
    expect(headingsFor({ heading: 'bubble', circuit: true }), 'a circuit board keeps its frames').toBe('plain')
  })

  it('a style file can ask for a heading look and the cork; nonsense is dropped', () => {
    expect(validTheme({ name: 'X', look: { heading: 'postit', pattern: 'cork' } })!.look).toEqual({ heading: 'postit', pattern: 'cork' })
    expect(validTheme({ name: 'X', look: { heading: 'tattoo' } })!.look).toBeUndefined()
  })

  it('draws a speech bubble: a box with a curved tail pointing back towards the title', () => {
    const right = speechBubble(160, 42, 1), left = speechBubble(160, 42, -1)
    expect(right, 'curved, not a straight wedge').toMatch(/ Q | C /)
    const pr = pts(right.replace(/A [\d.]+ [\d.]+ 0 0 1 /g, 'L ')), pl = pts(left.replace(/A [\d.]+ [\d.]+ 0 0 1 /g, 'L '))
    // The tail reaches below the box (centred on 0, 0), on the side nearer the title.
    const tipR = pr.reduce((a, b) => (b[1] > a[1] ? b : a)), tipL = pl.reduce((a, b) => (b[1] > a[1] ? b : a))
    expect(tipR[1], 'below the box').toBeGreaterThan(21 + 6)
    expect(tipR[0], 'a heading right of the title points left').toBeLessThan(0)
    expect(tipL[0], 'a heading left of the title points right').toBeGreaterThan(0)
  })

  it('rings a heading in highlighter: a closed loop round the box, in at least four colours', () => {
    expect(new Set(HIGHLIGHTERS).size).toBeGreaterThanOrEqual(4)
    const ring = pts(highlightRing(160, 42, 3))
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
    expect(Math.min(...xs)).toBeLessThan(-80 + 4)
    expect(Math.max(...xs)).toBeGreaterThan(80 - 4)
    expect(Math.min(...ys)).toBeLessThan(-21 + 4)
    expect(Math.max(...ys)).toBeGreaterThan(21 - 4)
    expect(highlightRing(160, 42, 3)).toBe(highlightRing(160, 42, 3))
  })
})

describe('Rambleboard bubbles and the Offload Clinic corkboard (REQ-019, REQ-020)', () => {
  const uri = (css: string) => decodeURIComponent(/url\("data:image\/svg\+xml,([^"]+)"\)/.exec(css)?.[1] ?? '')

  it('Rambleboard\'s page is overlapping speech bubbles of various sizes saying Ramble and Blah blah', () => {
    expect(DEFAULT_THEME.look).toMatchObject({ heading: 'bubble', pattern: 'bubbles' })
    const svg = uri(backdropCss(DEFAULT_THEME))
    const bubbles = [...svg.matchAll(/<path class="bubble"[^>]*d="([^"]+)"/g)].map((m) => m[1])
    expect(bubbles.length, 'a page full of bubbles').toBeGreaterThanOrEqual(8)
    const widths = bubbles.map((d) => { const x = pts(d.replace(/A [\d.]+ [\d.]+ 0 0 [01] /g, 'L ')).map((p) => p[0]); return Math.max(...x) - Math.min(...x) })
    expect(Math.max(...widths) / Math.min(...widths), 'various sizes').toBeGreaterThan(1.6)
    expect(svg).toContain('>Ramble<')
    expect(svg).toMatch(/>Blah blah</)
    // "Blah blah blah" is three Blahs stacked.
    expect(svg).toMatch(/<text[^>]*>(?:<tspan[^>]*>Blah<\/tspan>){3}<\/text>/)
  })

  it('Rambleboard\'s bubbles are lighter than other patterns\' shapes, but their words and outlines keep the darker shade', () => {
    const gap = (h: string) => Math.max(...rgb(h).map((v, i) => Math.abs(v - rgb(DEFAULT_THEME.colors.paper)[i])))
    const svg = uri(backdropCss(DEFAULT_THEME))
    const blobShades = [...new Set([...uri(backdropCss({ ...DEFAULT_THEME, look: { pattern: 'blobs' } })).matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()))]
    const darker = blobShades.reduce((a, b) => (gap(b) > gap(a) ? b : a))
    const bubbleFills = new Set([...svg.matchAll(/<path class="bubble" fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()))
    const strokes = new Set([...svg.matchAll(/<path class="bubble"[^>]*stroke="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()))
    const words = new Set([...svg.matchAll(/<text fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toLowerCase()))
    for (const f of bubbleFills) {
      expect(gap(f), 'lighter: half as far from the paper').toBeLessThanOrEqual(Math.ceil(Math.max(...blobShades.map(gap)) / 2))
      expect(gap(f), 'still visible').toBeGreaterThan(0)
    }
    expect([...words], 'the words keep the darker shade').toEqual([darker])
    expect([...strokes], 'and so do the outlines').toEqual([darker])
    // Enough contrast between the words and their bubble to read them.
    for (const f of bubbleFills) expect(gap(darker) - gap(f)).toBeGreaterThanOrEqual(4)
  })

  it('the cork is cork-brown with grain, the same every time, and items sit on it as pale cards', () => {
    const t = validTheme({ name: 'Offload', colors: { paper: '#f2efe9' }, look: { heading: 'postit', pattern: 'cork' } })!
    const css = backdropCss(t)
    expect(css).toBe(backdropCss(t))
    const base = /background-color:(#[0-9a-f]{6})/i.exec(css)?.[1]
    expect(base, 'a base colour').toBeTruthy()
    const [r, g, b] = rgb(base!)
    expect(r > g && g > b, `${base} is brown`).toBe(true)
    expect(uri(css).match(/<(?:ellipse|circle|path)/g)?.length ?? 0, 'grain').toBeGreaterThan(40)
    expect(css).toMatch(/\.node\.item[^{]*\.shape\{fill:/)
  })
})

describe('the R speech bubble and the desktop launcher (REQ-021, REQ-022)', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

  it('the page\'s favicon is a speech bubble with an R', () => {
    expect(read('../index.html')).toMatch(/<link rel="icon"[^>]*href="\/favicon\.svg"/)
    const svg = read('../public/favicon.svg')
    expect(svg, 'a bubble with a tail').toMatch(/<path[^>]*d="[^"]*Q[^"]*"/)
    expect(svg).toMatch(/>R<\/text>/)
    expect(existsSync(new URL('../public/rambleboard.ico', import.meta.url)), 'the shortcut icon').toBe(true)
  })

  it('the launcher starts only what is not running, then opens the board', () => {
    const start = read('../../scripts/start-rambleboard.ps1')
    expect(start).toMatch(/Test-Port 8790/)
    expect(start).toMatch(/Test-Port 5181/)
    expect(start).toMatch(/Start-Process 'http:\/\/127\.0\.0\.1:5181\/'/)
    const install = read('../../scripts/install-shortcut.ps1')
    expect(install).toMatch(/start-rambleboard\.ps1/)
    expect(install).toMatch(/rambleboard\.ico/)
  })
})

describe('Chalkboard: underlined headings, items without boxes (REQ-023, REQ-024)', () => {
  it('Chalkboard asks for both, and a style file can too', () => {
    expect(byName('Chalkboard').look).toMatchObject({ heading: 'underline', boxless: true })
    expect(validTheme({ name: 'X', look: { heading: 'underline', boxless: true } })!.look).toEqual({ heading: 'underline', boxless: true })
  })

  it('hides item outlines, but not while an item is selected', () => {
    const css = themeVars(byName('Chalkboard'))
    expect(css).toContain('.node.item:not(.selected) .shape{stroke:transparent}')
    expect(themeVars(byName('Clean'))).not.toContain('.node.item:not(.selected) .shape{stroke:transparent}')
  })
})
