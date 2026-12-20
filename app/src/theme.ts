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
}

const LOOKS = ['glow', 'sketch', 'bold', 'ruled', 'leather'] as const

const HAND = "'Segoe Print', 'Bradley Hand', 'Caveat', 'Comic Sans MS', cursive"
const UI = "'Segoe UI', system-ui, sans-serif"

export const DEFAULT_THEME: Theme = {
  name: 'Rambleboard',
  colors: { paper: '#f5f0e6', card: '#fffdf8', ink: '#1f2a2e', muted: '#6b7370', heading: '#23805a', accent: '#e2725b', tick: '#2e9e5b', fresh: '#ffe9a8' },
  fonts: { labels: HAND, headings: HAND, ui: UI },
}

export const BUILT_IN: Theme[] = [
  DEFAULT_THEME,
  {
    name: 'Clean',
    colors: { paper: '#f4f6f8', card: '#ffffff', ink: '#17212b', muted: '#5f6b76', heading: '#1d4e89', accent: '#e0a100', tick: '#2a8f5c', fresh: '#fff2c2' },
    fonts: { labels: UI, headings: "'Segoe UI Semibold', 'Segoe UI', system-ui, sans-serif", ui: UI },
  },
  {
    name: 'Chalkboard',
    colors: { paper: '#22342c', card: '#2b4137', ink: '#f2efe2', muted: '#b9c4bb', heading: '#ffd479', accent: '#ff9f80', tick: '#9be3a8', fresh: '#4a6152' },
    fonts: { labels: HAND, headings: HAND, ui: UI },
  },
  {
    name: 'Cyberpunk',
    colors: { paper: '#07070d', card: '#0d0d1a', ink: '#d9f7ff', muted: '#7d86b3', heading: '#ff2bd6', accent: '#00f0ff', tick: '#39ff14', fresh: '#2a1550' },
    fonts: {
      labels: "'Bahnschrift', 'Consolas', 'Segoe UI', sans-serif",
      headings: "'Bahnschrift SemiBold', 'Bahnschrift', 'Consolas', 'Segoe UI', sans-serif",
      ui: "'Bahnschrift', 'Segoe UI', sans-serif",
    },
    look: { glow: true },
  },
  {
    name: 'Leather notebook',
    colors: { paper: '#f3e8cf', card: '#fbf3df', ink: '#22264a', muted: '#7d6c55', heading: '#8a2f1c', accent: '#6b3d22', tick: '#2f6b3a', fresh: '#f4dc8f' },
    fonts: {
      labels: "'Segoe Print', 'Bradley Hand', 'Ink Free', 'Comic Sans MS', cursive",
      headings: "'Ink Free', 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive",
      ui: UI,
    },
    look: { sketch: true, bold: true, ruled: true, leather: true },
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
  if (l.bold) css += `.label,.label.item{font-weight:700}#list li{font-weight:700}`
  if (l.ruled)
    css +=
      `main,.frame{background-image:linear-gradient(90deg,transparent 46px,#c2413566 46px,#c2413566 48px,transparent 48px),` +
      `repeating-linear-gradient(180deg,transparent 0,transparent 31px,#5b7fb033 31px,#5b7fb033 32px)}`
  if (l.leather)
    css +=
      `header.bar,#input{background:radial-gradient(ellipse at 30% 20%,#7a4a2c,#4e2c18 70%,#3d2212);color:#f1e2c4;border-color:#2b170b}` +
      `header.bar .opt,header.bar .brand{color:#f1e2c4}#status{color:#d9c39c}header.bar{box-shadow:inset 0 -3px 0 #2b170b66}`
  return css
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
