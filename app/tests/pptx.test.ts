import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { cardHeading, pictureBox, pptxDeck } from '../src/pptx'
import type { Slide } from '../src/types'
import { BUILT_IN } from '../src/theme'

// A 1x1 PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const slides: Slide[] = [
  { id: 'P1', title: 'Growing the shop · Hierarchy', view: 'map', svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', w: 1600, h: 900, cards: [] },
  {
    id: 'P2', title: 'Booking a client call & <drawing>', view: 'canvas', svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', w: 1600, h: 1000,
    cards: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.4, html: '<!doctype html><h2>Claude&#39;s <b>desk</b> &amp; you</h2>' }],
  },
]

describe('PowerPoint export', () => {
  it('makes one slide per saved slide, with editable titles, pictures and notes', async () => {
    const seen: [number, number][] = []
    const data = await pptxDeck('Clinic', slides, async (_svg, w, h) => (seen.push([w, h]), PNG))
    expect(seen).toEqual([[1600, 900], [1600, 1000]])
    const zip = await JSZip.loadAsync(data)
    const names = Object.keys(zip.files)
    expect(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))).toHaveLength(2)
    expect(names.filter((n) => n.startsWith('ppt/media/') && !zip.files[n].dir)).toHaveLength(2)
    const s1 = await zip.file('ppt/slides/slide1.xml')!.async('string')
    expect(s1).toContain('Growing the shop · Hierarchy')
    const s2 = await zip.file('ppt/slides/slide2.xml')!.async('string')
    // Titles are escaped XML, the card is a labelled box.
    expect(s2).toContain('Booking a client call &amp; &lt;drawing&gt;')
    expect(s2).toContain('roundRect')
    expect(s2).toContain('Live card: open the HTML deck to play it.')
    const notes = names.filter((n) => /notesSlide\d+\.xml$/.test(n))
    expect(notes.length).toBeGreaterThanOrEqual(2)
    const pres = await zip.file('ppt/presentation.xml')!.async('string')
    expect(pres).toMatch(/sldSz cx="12192000" cy="6858000"/)
  })

  it('fits each picture under the title without stretching it', () => {
    for (const [w, h] of [[1600, 900], [1600, 1400], [1600, 500]]) {
      const b = pictureBox(w, h)
      expect(b.w / b.h).toBeCloseTo(w / h, 5)
      expect(b.x).toBeGreaterThanOrEqual(0.39)
      expect(b.x + b.w).toBeLessThanOrEqual(13.333 - 0.39)
      expect(b.y).toBeGreaterThanOrEqual(1.1)
      expect(b.y + b.h).toBeLessThanOrEqual(7.5 - 0.39)
    }
  })

  it('names a card by its heading', () => {
    expect(cardHeading('<h2>Claude&#39;s <b>desk</b> &amp; you</h2>')).toBe("Claude's desk & you")
    expect(cardHeading('<title>Context window</title><h1>Other</h1>')).toBe('Context window')
    expect(cardHeading('<p>no heading</p>')).toBe('Card')
  })

  it('makes linked labels jump to their slide, and wears the style', async () => {
    const linked: Slide[] = [
      { ...slides[0], page: 'P1', links: [{ x: 0.1, y: 0.2, w: 0.2, h: 0.05, page: 'P3' }] },
      { ...slides[1], page: 'P2', cards: [] },
      { ...slides[0], id: 'P3', title: 'Marketing', page: 'P3' },
    ]
    const svgs: string[] = []
    const chalk = BUILT_IN.find((t) => t.name === 'Chalkboard')!
    const data = await pptxDeck('Clinic', linked, async (svg) => (svgs.push(svg), PNG), chalk)
    expect(svgs[0]).toContain('--paper:#22342c')
    const zip = await JSZip.loadAsync(data)
    const s1 = await zip.file('ppt/slides/slide1.xml')!.async('string')
    expect(s1).toContain('hlinkClick')
    expect(s1).toContain('ppaction://hlinksldjump')
    expect(s1).toContain('22342C') // the style's paper as the background
    const rels = await zip.file('ppt/slides/_rels/slide1.xml.rels')!.async('string')
    expect(rels).toContain('slide3.xml')
  })
})
