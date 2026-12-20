import { describe, expect, it } from 'vitest'
import { BUILT_IN, DEFAULT_THEME, findTheme, fontFaces, themedSvg, themeVars, validTheme } from '../src/theme'
import { classify } from '../src/commands'
import { deckHtml } from '../src/slides'

const clinic = {
  name: 'Offload Clinic',
  colors: { paper: '#f2efe9', ink: '#1c2622', heading: '#1f3a33', accent: '#CF4329', tick: '#246' },
  fonts: { labels: "'Figtree', 'Segoe UI', sans-serif", headings: "'Bricolage Grotesque', sans-serif" },
  fontFiles: [{ family: 'Figtree', weight: '300 900', src: 'data:font/woff2;base64,AAAA' }],
  voice: 'Warm, plain, no jargon.',
}

describe('styles', () => {
  it('keeps what is valid and falls back for the rest', () => {
    const t = validTheme(clinic)!
    expect(t.colors.paper).toBe('#f2efe9')
    expect(t.colors.accent).toBe('#cf4329')
    expect(t.colors.tick).toBe('#224466')
    expect(t.colors.card).toBe(DEFAULT_THEME.colors.card)
    expect(t.fonts.ui).toBe(DEFAULT_THEME.fonts.ui)
    expect(t.fontFiles).toHaveLength(1)
    expect(t.voice).toBe('Warm, plain, no jargon.')
  })

  it('refuses anything that could break out of the CSS', () => {
    const t = validTheme({
      name: 'Evil',
      colors: { paper: 'red;}body{display:none', ink: 'url(x)' },
      fonts: { labels: "x}</style><script>alert(1)</script>" },
      fontFiles: [{ family: 'X', src: 'https://evil.test/font.woff2' }, { family: 'Y);}', src: 'data:font/woff2;base64,AA' }],
    })!
    expect(t.colors.paper).toBe(DEFAULT_THEME.colors.paper)
    expect(t.colors.ink).toBe(DEFAULT_THEME.colors.ink)
    expect(t.fonts.labels).toBe(DEFAULT_THEME.fonts.labels)
    expect(t.fontFiles).toBeUndefined()
    expect(validTheme({ colors: {} })).toBeNull()
    expect(validTheme('nope')).toBeNull()
  })

  it('turns into CSS variables and font faces', () => {
    const t = validTheme(clinic)!
    expect(themeVars(t)).toContain('--cat:#1f3a33')
    expect(themeVars(t)).toContain("--head:'Bricolage Grotesque', sans-serif")
    expect(fontFaces(t)).toContain("font-family:'Figtree'")
    expect(fontFaces(t)).toContain('font-weight:300 900')
  })

  it('dresses a slide picture after its own styles, fonts only when asked', () => {
    const t = validTheme(clinic)!
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><style>:root{--paper:#fff}</style><g/></svg>'
    const out = themedSvg(svg, t)
    expect(out.indexOf('--paper:#f2efe9')).toBeGreaterThan(out.indexOf('--paper:#fff'))
    expect(out).not.toContain('@font-face')
    expect(themedSvg(svg, t, true)).toContain('@font-face')
    expect(themedSvg(svg, undefined)).toBe(svg)
  })

  it('finds a style by what someone said', () => {
    const all = [...BUILT_IN, validTheme(clinic)!]
    expect(findTheme(all, 'the Offload Clinic style guide')?.name).toBe('Offload Clinic')
    expect(findTheme(all, 'offload clinic')?.name).toBe('Offload Clinic')
    expect(findTheme(all, 'chalkboard')?.name).toBe('Chalkboard')
    expect(findTheme(all, 'purple')).toBeUndefined()
  })

  it('hears "Board, use the Offload Clinic style"', () => {
    expect(classify('Board, apply the Offload Clinic style guide.')).toEqual({ kind: 'instant', cmd: { kind: 'style', name: 'offload clinic' } })
    expect(classify('Board, use the chalkboard theme')).toEqual({ kind: 'instant', cmd: { kind: 'style', name: 'chalkboard' } })
    // Templates still work.
    expect(classify('Board, make this a SWOT')).toMatchObject({ kind: 'instant', cmd: { kind: 'template' } })
  })

  it('carries the style into the HTML deck', () => {
    const t = validTheme(clinic)!
    const html = deckHtml('Deck', [{ id: 'P1', title: 'One', view: 'map', svg: '<svg xmlns="http://www.w3.org/2000/svg"><style>.a{}</style></svg>', w: 1600, h: 900, cards: [] }], t)
    expect(html).toContain('--paper:#f2efe9')
    expect(html).toContain("font-family:'Figtree'")
    expect(html).toMatch(/rb-pics">\[".*--cat:#1f3a33/)
  })
})
