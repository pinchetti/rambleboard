/**
 * Styles (slice 11): a board's colours, fonts and brand voice. One style applies to the whole
 * deck: the live board, the sidebar, the HTML deck and PowerPoint. Slides are pictured without
 * a style and get it when they are shown, so changing style restyles every slide.
 */

export interface Theme {
  name: string
  colors: {
    /** Page background. */
    paper: string
    /** Sheets on the paper: the canvas, card backs. */
    card: string
    ink: string
    muted: string
    /** Headings (categories) and slide titles. */
    heading: string
    /** The one accent: the title's outline, selection. */
    accent: string
    tick: string
    /** The highlight on something just added. */
    fresh: string
  }
  fonts: {
    /** Items and canvas labels. */
    labels: string
    /** Headings, the board's title, slide titles. */
    headings: string
    /** Buttons and small text. */
    ui: string
  }
  /** Font files (data: URLs), so a deck shows the right fonts on any computer. */
  fontFiles?: { family: string; weight?: string; style?: string; src: string }[]
  /** How the model words new labels and cards, in the owner's brand voice. */
  voice?: string
  /** Beyond colours and fonts. */
  look?: Look
}

export interface Look {
  /** Lines and words glow in their own colour, like neon. */
  glow?: boolean
  /** Looser, hand-drawn outlines: ovals whose end doesn't quite meet their start. */
  sketch?: boolean
  /** Every label in bold, for handwriting that has to be read from across the room. */
  bold?: boolean
  /** Ruled lines and a margin on the page, like a notebook. */
  ruled?: boolean
  /** A leather cover round the page: the bars above and below. */
  leather?: boolean
  /** A computer screen: exact outlines, lines routed like circuit traces, headings as frames (slice 13). */
  circuit?: boolean
  /** Exact rounded boxes and ovals, curves kept: tidy, not hand-drawn. */
  crisp?: boolean
  /** The background pattern (slice 13). Unset: blobs, or nothing on a ruled page. */
  pattern?: Pattern
  /** How headings are drawn: post-it notes, a highlighter ring, speech bubbles or an underline. Unset: plain boxes. */
  heading?: Heading
  /** Items without an outline round them (Chalkboard). */
  boxless?: boolean
  /** The buttons and menus round the board (slice 16). Unset: the set that suits the rest of the look. */
  controls?: Controls
}

export type Pattern = 'blobs' | 'bubbles' | 'cork' | 'facets' | 'chalk' | 'skyline' | 'none'
const PATTERNS: Pattern[] = ['blobs', 'bubbles', 'cork', 'facets', 'chalk', 'skyline', 'none']
export type Heading = 'postit' | 'highlight' | 'bubble' | 'underline'
export type Controls = 'plain' | 'bubble' | 'clean' | 'chalk' | 'neon' | 'leather' | 'panel'
const CONTROLS: Controls[] = ['plain', 'bubble', 'clean', 'chalk', 'neon', 'leather', 'panel']
const HEADINGS: Heading[] = ['postit', 'highlight', 'bubble', 'underline']

const LOOKS = ['glow', 'sketch', 'bold', 'ruled', 'leather', 'circuit', 'crisp', 'boxless'] as const

import { PIXEL_FAMILY, PIXEL_FONT } from './pixelFont'
import { rng, speechBubble } from './rough'

const PIXEL = `'${PIXEL_FAMILY}', 'Consolas', 'Lucida Console', monospace`
const HAND = "'Segoe Print', 'Bradley Hand', 'Caveat', 'Comic Sans MS', cursive"
const UI = "'Segoe UI', system-ui, sans-serif"

export const DEFAULT_THEME: Theme = {
  name: 'Rambleboard',
  colors: { paper: '#f5f0e6', card: '#fffdf8', ink: '#1f2a2e', muted: '#6b7370', heading: '#23805a', accent: '#e2725b', tick: '#2e9e5b', fresh: '#ffe9a8' },
  fonts: { labels: HAND, headings: HAND, ui: UI },
  look: { heading: 'bubble', pattern: 'bubbles' },
}

export const BUILT_IN: Theme[] = [
  DEFAULT_THEME,
  {
    name: 'Clean',
    colors: { paper: '#f4f6f8', card: '#ffffff', ink: '#17212b', muted: '#5f6b76', heading: '#1d4e89', accent: '#e0a100', tick: '#2a8f5c', fresh: '#fff2c2' },
    fonts: { labels: UI, headings: "'Segoe UI Semibold', 'Segoe UI', system-ui, sans-serif", ui: UI },
    look: { crisp: true, pattern: 'none' },
  },
  {
    name: 'Chalkboard',
    colors: { paper: '#22342c', card: '#2b4137', ink: '#f2efe2', muted: '#b9c4bb', heading: '#ffd479', accent: '#ff9f80', tick: '#9be3a8', fresh: '#4a6152' },
    fonts: { labels: HAND, headings: HAND, ui: UI },
    look: { pattern: 'chalk', heading: 'underline', boxless: true },
  },
  {
    name: 'Cyberpunk',
    colors: { paper: '#0a0e22', card: '#0e1330', ink: '#d9f7ff', muted: '#7d86b3', heading: '#ff2bd6', accent: '#00f0ff', tick: '#39ff14', fresh: '#2a1550' },
    fonts: { labels: PIXEL, headings: PIXEL, ui: "'Bahnschrift', 'Segoe UI', sans-serif" },
    fontFiles: [{ family: PIXEL_FAMILY, src: PIXEL_FONT }],
    look: { glow: true, circuit: true, pattern: 'skyline' },
  },
  {
    name: 'Leather notebook',
    colors: { paper: '#f3e8cf', card: '#fbf3df', ink: '#22264a', muted: '#7d6c55', heading: '#8a2f1c', accent: '#6b3d22', tick: '#2f6b3a', fresh: '#f4dc8f' },
    fonts: {
      labels: "'Segoe Print', 'Bradley Hand', 'Ink Free', 'Comic Sans MS', cursive",
      headings: "'Ink Free', 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive",
      ui: UI,
    },
    look: { sketch: true, bold: true, ruled: true, leather: true, heading: 'highlight' },
  },
]

const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
/** Font stacks: names, quotes, commas, spaces, hyphens. Nothing that could end the CSS rule. */
const FONT = /^[\w\s,'"-]{1,200}$/
const FONT_SRC = /^data:(?:font\/[\w.+-]+|application\/(?:font-[\w.+-]+|x-font-[\w.+-]+|octet-stream));base64,[A-Za-z0-9+/=]+$/

/** A style from a file or the model, made safe: anything missing or odd falls back to the default. */
export function validTheme(raw: unknown): Theme | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<Theme> & { colors?: Record<string, unknown>; fonts?: Record<string, unknown> }
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 60) : ''
  if (!name) return null
  const colors = { ...DEFAULT_THEME.colors }
  for (const k of Object.keys(colors) as (keyof Theme['colors'])[]) {
    const v = r.colors?.[k]
    if (typeof v === 'string' && COLOR.test(v.trim())) colors[k] = `#${pptColor(v.trim()).toLowerCase()}`
  }
  const fonts = { ...DEFAULT_THEME.fonts }
  for (const k of Object.keys(fonts) as (keyof Theme['fonts'])[]) {
    const v = r.fonts?.[k]
    if (typeof v === 'string' && FONT.test(v.trim())) fonts[k] = v.trim()
  }
  const fontFiles = Array.isArray(r.fontFiles)
    ? r.fontFiles
        .filter((f) => f && typeof f.family === 'string' && /^[\w\s-]{1,60}$/.test(f.family) && typeof f.src === 'string' && FONT_SRC.test(f.src))
        .map((f) => ({
          family: f.family,
          src: f.src,
          ...(typeof f.weight === 'string' && /^\d{3}(?: \d{3})?$/.test(f.weight) ? { weight: f.weight } : {}),
          ...(f.style === 'italic' ? { style: 'italic' } : {}),
        }))
    : []
  const voice = typeof r.voice === 'string' ? r.voice.trim().slice(0, 800) : ''
  const raw2 = (r.look ?? {}) as Record<string, unknown>
  const look: Look = {}
  for (const k of LOOKS) if (raw2[k] === true) look[k] = true
  if (PATTERNS.includes(raw2.pattern as Pattern)) look.pattern = raw2.pattern as Pattern
  if (HEADINGS.includes(raw2.heading as Heading)) look.heading = raw2.heading as Heading
  if (CONTROLS.includes(raw2.controls as Controls)) look.controls = raw2.controls as Controls
  return { name, colors, fonts, ...(fontFiles.length ? { fontFiles } : {}), ...(voice ? { voice } : {}), ...(Object.keys(look).length ? { look } : {}) }
}

/** The style as CSS custom properties (the names style.css uses), and the rules for its look. */
export function themeVars(t: Theme, selector = ':root'): string {
  const c = t.colors
  return `${selector}{--paper:${c.paper};--card:${c.card};--ink:${c.ink};--muted:${c.muted};--cat:${c.heading};--accent:${c.accent};--tick:${c.tick};--tick-auto:${c.tick}88;--fresh:${c.fresh};--hand:${t.fonts.labels};--head:${t.fonts.headings};--ui:${t.fonts.ui}}${lookCss(t.look)}`
}

/** The look as CSS. Works on the live board, in slide pictures and in exports, which all use the same classes. */
function lookCss(l: Look | undefined): string {
  if (!l) return ''
  let css = ''
  if (l.glow) {
    const glow = (v: string, r = 4) => `filter:drop-shadow(0 0 ${r / 2}px ${v}) drop-shadow(0 0 ${r}px ${v})`
    css +=
      `.shape,.flow,.flow-head,.conn,.label{${glow('var(--accent)', 3)}}` +
      `.node.cat .shape,.conn.cat,.label.cat{${glow('var(--cat)')}}` +
      `.node.root .shape{${glow('var(--accent)', 6)}}` +
      `.tick{${glow('var(--tick)')}}` +
      `.label.item{filter:drop-shadow(0 0 2px var(--accent))}`
  }
  if (l.boxless) css += `.node.item:not(.selected) .shape{stroke:transparent}`
  if (l.bold) css += `.label,.label.item{font-weight:700}#list li{font-weight:700}`
  if (l.ruled)
    css +=
      `main,.frame{background-image:linear-gradient(90deg,transparent 46px,#c2413566 46px,#c2413566 48px,transparent 48px),` +
      `repeating-linear-gradient(180deg,transparent 0,transparent 31px,#5b7fb033 31px,#5b7fb033 32px)}`
  if (l.circuit)
    css +=
      // Pads at both ends of a trace, square ends, thin exact outlines; the pixel font runs wide, so a size down.
      `.conn{marker-start:url(#rb-via);marker-end:url(#rb-via);stroke-linecap:square}` +
      `.conn,.flow,.shape,#canvas .arrow{stroke-linejoin:miter}` +
      `.shape{stroke-width:1.6}.node.cat .shape{fill:color-mix(in srgb,var(--cat) 16%,transparent);stroke-width:2}` +
      `.node.root .shape{fill:color-mix(in srgb,var(--accent) 10%,transparent)}` +
      `.label.item{font-size:15px}.label.cat{font-size:16px;text-transform:uppercase;letter-spacing:1px;fill:color-mix(in srgb,var(--cat) 35%,#fff)}.label.root{font-size:21px;text-transform:uppercase;letter-spacing:2px}` +
      // Headings and items glow less here: pixel letters blur under a wide glow.
      `.label.cat{filter:drop-shadow(0 0 2px var(--cat))}.label{filter:drop-shadow(0 0 1.5px var(--accent))}` +
      `#canvas .canvas-bg{fill:color-mix(in srgb,var(--card) 72%,transparent)}#list li,#list h2,#list h1{letter-spacing:.5px}`
  if (l.leather)
    css +=
      `header.bar,#input{background:radial-gradient(ellipse at 30% 20%,#7a4a2c,#4e2c18 70%,#3d2212);color:#f1e2c4;border-color:#2b170b}` +
      `header.bar .opt,header.bar .brand{color:#f1e2c4}#status{color:#d9c39c}header.bar{box-shadow:inset 0 -3px 0 #2b170b66}`
  return css
}

// ── background patterns (slice 13) ───────────────────────────────────

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
const chans = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** Paper moved towards the ink by k, at most 10 a channel, so labels keep their contrast. */
function shade(paper: string, ink: string, k: number, scale = 1): string {
  const p = chans(paper), q = chans(ink)
  return '#' + p.map((v, i) => hex2(v + Math.max(-10, Math.min(10, (q[i] - v) * k)) * scale)).join('')
}
/** Paper darkened by up to `by` a channel (the skyline is darker than the sky). */
const darker = (paper: string, by: number) => '#' + chans(paper).map((v) => hex2(v - by)).join('')
const n1 = (v: number) => v.toFixed(1)

/** A soft closed blob round (cx, cy). */
function blob(r: () => number, cx: number, cy: number, rad: number): string {
  const n = 7
  const p = Array.from({ length: n }, (_, i) => {
    const a = (Math.PI * 2 * i) / n + r() * 0.4
    const k = rad * (0.7 + r() * 0.5)
    return [cx + Math.cos(a) * k, cy + Math.sin(a) * k * 0.8]
  })
  // Closed Catmull-Rom through the points, as cubic curves.
  let d = `M${n1(p[0][0])} ${n1(p[0][1])}`
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [p[(i - 1 + n) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]]
    d += `C${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`
  }
  return d + 'Z'
}

/** Draw `inner` again one tile left, right, up and down, so the pattern tiles without seams. */
const wrapped = (inner: string, w: number, h: number) =>
  `<g id="t">${inner}</g>` + [[-w, 0], [w, 0], [0, -h], [0, h], [-w, -h], [w, h], [-w, h], [w, -h]].map(([x, y]) => `<use href="#t" x="${x}" y="${y}"/>`).join('')

function blobsSvg(a: string, b: string): string {
  const r = rng(11), W = 560, H = 560
  let inner = ''
  for (let i = 0; i < 4; i++) inner += `<path fill="${a}" d="${blob(r, r() * W, r() * H, 110 + r() * 60)}"/>`
  for (let i = 0; i < 4; i++) inner += `<path fill="${b}" d="${blob(r, r() * W, r() * H, 50 + r() * 40)}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${wrapped(inner, W, H)}</svg>`
}

function facetsSvg(a: string, b: string): string {
  const r = rng(5), N = 6, W = 600, H = 600, cw = W / N, ch = H / N
  // A jittered grid whose last row and column repeat the first, so it tiles.
  const jit = Array.from({ length: N }, () => Array.from({ length: N }, () => [(r() - 0.5) * cw * 0.6, (r() - 0.5) * ch * 0.6]))
  const pt = (i: number, j: number) => [i * cw + jit[i % N][j % N][0], j * ch + jit[i % N][j % N][1]]
  let inner = ''
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const [p, q, s, t] = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)]
      for (const tri of [[p, q, s], [p, s, t]]) {
        const v = r()
        if (v < 0.35) continue
        inner += `<path fill="${v < 0.7 ? a : b}" d="M${tri.map((z) => `${n1(z[0])} ${n1(z[1])}`).join('L')}Z"/>`
      }
    }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${wrapped(inner, W, H)}</svg>`
}

function chalkSvg(a: string, b: string): string {
  const r = rng(23), W = 640, H = 640
  let inner = ''
  for (let i = 0; i < 7; i++) inner += `<ellipse fill="${i % 2 ? b : a}" cx="${n1(r() * W)}" cy="${n1(r() * H)}" rx="${n1(60 + r() * 110)}" ry="${n1(25 + r() * 45)}" transform="rotate(${n1(r() * 40 - 20)})"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><filter id="s"><feGaussianBlur stdDeviation="22"/></filter><g filter="url(#s)">${wrapped(inner, W, H)}</g></svg>`
}

/**
 * A night skyline (Cyberpunk): two depths of near-black towers on the dark blue sky, a few
 * windows lit faintly in the style's own colours. Fixed seed, so it is the same every time.
 */
function skylineSvg(t: Theme): string {
  const r = rng(77), W = 1400, H = 520
  const far = darker(t.colors.paper, 5), near = darker(t.colors.paper, 10)
  const lights = [t.colors.accent, t.colors.heading, '#ffb347', t.colors.tick]
  let out = ''
  const row = (cls: 'far' | 'near', fill: string, minH: number, maxH: number, minW: number, maxW: number, lit: number) => {
    let x = -20
    while (x < W) {
      const w = minW + r() * (maxW - minW), h = minH + r() * (maxH - minH), top = H - h
      out += `<rect class="${cls}" fill="${fill}" x="${n1(x)}" y="${n1(top)}" width="${n1(w)}" height="${n1(h)}"/>`
      if (r() < 0.3) out += `<rect class="${cls}" fill="${fill}" x="${n1(x + w / 2 - 1)}" y="${n1(top - 18 - r() * 30)}" width="2" height="50"/>`
      // Windows on a grid; only a few lit, and dimly.
      for (let y = top + 10; y < H - 14; y += 13)
        for (let wx = x + 6; wx < x + w - 8; wx += 9)
          if (r() < lit) out += `<rect fill="${lights[Math.floor(r() * lights.length)]}" opacity="${(0.1 + r() * 0.16).toFixed(2)}" x="${n1(wx)}" y="${n1(y)}" width="4" height="6"/>`
      x += w + r() * 6
    }
  }
  row('far', far, 180, 420, 40, 90, 0.03)
  row('near', near, 80, 260, 60, 130, 0.045)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><filter id="g"><feGaussianBlur stdDeviation="0.8"/></filter><g filter="url(#g)">${out}</g></svg>`
}

/** Rough width of a word in the bubbles' comic font, as a share of the font size. */
const COMIC_W = 0.56
const COMIC = 'Comic Sans MS, Segoe Print, Chalkboard SE, cursive'

/**
 * Rambleboard's page: comic speech bubbles of various sizes, overlapping, saying "Ramble",
 * "Blah blah" or "Blah blah blah" (three Blahs stacked, so nearly square). Two shades of the
 * paper: the bubbles a light one (half the usual pattern shade), outline and words the darker one.
 */
function bubblesSvg(a: string, b: string): string {
  const r = rng(31), W = 720, H = 720
  let inner = ''
  for (let i = 0; i < 16; i++) {
    const kind = i % 3, size = 13 + r() * 20, side: 1 | -1 = r() < 0.5 ? 1 : -1
    const cx = r() * W, cy = r() * H
    const lines = kind === 0 ? ['Ramble'] : kind === 1 ? ['Blah blah'] : ['Blah', 'Blah', 'Blah']
    const longest = Math.max(...lines.map((l) => l.length))
    const w = longest * size * COMIC_W + size * 1.6
    const h = lines.length * size * 1.15 + size * 0.9
    inner += `<path class="bubble" fill="${a}" stroke="${b}" stroke-width="2" d="${speechBubble(w, h, side, cx, cy, size * 0.8)}"/>`
    const top = cy - (lines.length * size * 1.15) / 2 + size * 0.85
    const text =
      lines.length === 1
        ? lines[0]
        : lines.map((l, k) => `<tspan x="${n1(cx)}" y="${n1(top + k * size * 1.15)}">${l}</tspan>`).join('')
    inner += `<text fill="${b}" font-family="${COMIC}" font-weight="700" font-size="${n1(size)}" text-anchor="middle" x="${n1(cx)}" y="${n1(top)}">${text}</text>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${wrapped(inner, W, H)}</svg>`
}

/** Cork's own colours: the base and its grains. Not the paper: a corkboard is brown. */
const CORK = { base: '#c49a6c', dark: ['#a87d50', '#94693f', '#b58a5c'], light: ['#d8b487', '#e0c097'] }

/** A corkboard (the Offload Clinic): grains of darker and lighter cork, the same every time. */
function corkSvg(): string {
  const r = rng(41), W = 360, H = 360
  let inner = ''
  for (let i = 0; i < 420; i++) {
    const light = r() < 0.35, pal = light ? CORK.light : CORK.dark
    const rx = 0.8 + r() * (light ? 2.2 : 3.2)
    inner += `<ellipse fill="${pal[Math.floor(r() * pal.length)]}" opacity="${(0.45 + r() * 0.5).toFixed(2)}" cx="${n1(r() * W)}" cy="${n1(r() * H)}" rx="${n1(rx)}" ry="${n1(rx * (0.5 + r() * 0.5))}"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${wrapped(inner, W, H)}</svg>`
}

const dataUri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`

/**
 * The page behind the board (slice 13), for the live board (`main`) and the deck's slides
 * (`.frame`): two shades of the paper in a pattern that suits the style. Nothing on a ruled page.
 */
export function backdropCss(t: Theme): string {
  const l = t.look ?? {}
  const p: Pattern = l.pattern ?? (l.ruled || l.leather ? 'none' : 'blobs')
  if (p === 'none') return ''
  const a = shade(t.colors.paper, t.colors.ink, 0.03), b = shade(t.colors.paper, t.colors.ink, 0.06)
  if (p === 'cork')
    return (
      `main,.frame{background-color:${CORK.base};background-image:${dataUri(corkSvg())}}` +
      // On cork, items and the title are pale cards pinned up, so they read.
      `.node.item:not(.fresh) .shape{fill:color-mix(in srgb,var(--card) 90%,transparent)}` +
      `.node.root .shape,.node.cat:not(.note) .shape{fill:color-mix(in srgb,var(--card) 92%,transparent)}`
    )
  if (p === 'skyline')
    return `main,.frame{background-image:${dataUri(skylineSvg(t))};background-repeat:repeat-x;background-position:left bottom;background-size:auto min(70%,520px)}`
  const svg = p === 'facets' ? facetsSvg(a, b) : p === 'chalk' ? chalkSvg(a, b) : p === 'bubbles' ? bubblesSvg(shade(t.colors.paper, t.colors.ink, 0.03, 0.5), b) : blobsSvg(a, b)
  return `main,.frame{background-image:${dataUri(svg)}}`
}

export function fontFaces(t: Theme): string {
  return (t.fontFiles ?? [])
    .map((f) => `@font-face{font-family:'${f.family}';src:url(${f.src});font-weight:${f.weight ?? '100 900'};font-style:${f.style ?? 'normal'};font-display:swap}`)
    .join('')
}

/**
 * A slide's SVG wearing a style. The style goes after the slide's own styles so it wins. Fonts
 * only when asked: an SVG drawn as a picture (PowerPoint) can't use the page's fonts.
 */
export function themedSvg(svg: string, t: Theme | undefined, withFonts = false): string {
  if (!t || t === DEFAULT_THEME) return svg
  const css = themeVars(t) + (withFonts ? fontFaces(t) : '')
  const at = svg.indexOf('</style>')
  if (at >= 0) return `${svg.slice(0, at + 8)}<style>${css}</style>${svg.slice(at + 8)}`
  return svg.replace(/(<svg\b[^>]*>)/, `$1<style>${css}</style>`)
}

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** The style someone named ("the offload clinic style"), from the ones the board knows. */
export function findTheme(themes: Theme[], said: string): Theme | undefined {
  const w = words(said).replace(/\b(?:the|my|our|style|guide|theme|look|brand|branding)\b/g, ' ').replace(/\s+/g, ' ').trim()
  if (!w) return undefined
  return themes.find((t) => words(t.name) === w) ?? themes.find((t) => words(t.name).includes(w) || w.includes(words(t.name)))
}

/** Hex as PowerPoint wants it (no #, six digits). */
export function pptColor(hex: string): string {
  const h = hex.replace('#', '')
  return (h.length === 3 ? h.replace(/./g, (c) => c + c) : h).toUpperCase()
}

/** The first family in a font stack, for programs that take one name. */
export const firstFont = (stack: string) => stack.split(',')[0].replace(/['"]/g, '').trim()

/** The style in words, for the card model, so cards match the board. Nothing for the default look. */
export function forCards(t: Theme | undefined): string {
  if (!t) return ''
  const c = t.colors
  return `Colours: background ${c.card}, page ${c.paper}, text ${c.ink}, headings ${c.heading}, accent ${c.accent}. Fonts (CSS): headings ${t.fonts.headings}; text ${t.fonts.labels}.${t.voice ? ` Voice: ${t.voice}` : ''}`
}
