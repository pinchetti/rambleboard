/**
 * PowerPoint export (spec slice 8): the saved slides as a .pptx anyone can open in PowerPoint,
 * Keynote or Google Slides. Each slide is a picture of the view with its title as real,
 * editable text. Cards can't run inside PowerPoint, so each becomes a labelled box where it sat,
 * pointing to the HTML deck. The library is loaded only when someone exports.
 */
import type { Slide } from './types'
import { slideImage } from './slides'
import { DEFAULT_THEME, firstFont, pptColor, themedSvg, type Theme } from './theme'

/** Turns a slide's SVG into a PNG data URL. Browsers draw it on a canvas; tests pass a fake. */
export type Rasterize = (svg: string, w: number, h: number, background?: string) => Promise<string>

// 16:9 in inches (PowerPoint's "Widescreen").
const W = 13.333
const H = 7.5
const MARGIN = 0.4
const TITLE_H = 0.7
/** A fully transparent pixel: stretched over a linked label, it makes the label clickable. */
const CLEAR_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII='

/** Where a w×h picture fits under the title, centred. */
export function pictureBox(w: number, h: number): { x: number; y: number; w: number; h: number } {
  const top = MARGIN + TITLE_H + 0.1
  const maxW = W - MARGIN * 2, maxH = H - top - MARGIN
  const k = Math.min(maxW / w, maxH / h)
  const pw = w * k, ph = h * k
  return { x: (W - pw) / 2, y: top + (maxH - ph) / 2, w: pw, h: ph }
}

/** A card's heading, for its stand-in box. */
export function cardHeading(html: string): string {
  const m = /<(h1|h2|h3|title)[^>]*>([\s\S]*?)<\/\1>/i.exec(html)
  const text = (m?.[2] ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  return decode(text) || 'Card'
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m),
  )
}

/**
 * Labels that open another slide (slice 10) become clickable areas that jump to that slide's
 * first picture. The style (slice 11) sets the colours, the title font and the picture.
 */
export async function pptxDeck(title: string, slides: Slide[], rasterize: Rasterize, theme: Theme = DEFAULT_THEME): Promise<ArrayBuffer> {
  const INK = pptColor(theme.colors.ink), HEAD = pptColor(theme.colors.heading), PAPER = pptColor(theme.colors.paper), CARD = pptColor(theme.colors.card)
  const MUTED = pptColor(theme.colors.muted)
  const firstOf = new Map<string, number>()
  slides.forEach((s, i) => s.page && !firstOf.has(s.page) && firstOf.set(s.page, i + 1))
  const { default: PptxGenJS } = await import('pptxgenjs')
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.title = title
  pptx.company = 'Rambleboard'

  for (const s of slides) {
    const slide = pptx.addSlide()
    slide.background = { color: PAPER }
    slide.addText(s.title, {
      x: MARGIN, y: MARGIN, w: W - MARGIN * 2, h: TITLE_H,
      fontFace: firstFont(theme.fonts.headings), fontSize: 26, color: HEAD, bold: true, align: 'center', valign: 'middle', fit: 'shrink',
    })
    const box = pictureBox(s.w, s.h)
    slide.addImage({ data: await rasterize(themedSvg(s.svg, theme, true), s.w, s.h, `#${PAPER}`), ...box, altText: s.title })
    for (const l of s.links ?? []) {
      const to = firstOf.get(l.page)
      if (!to) continue
      slide.addImage({
        data: CLEAR_PNG, x: box.x + l.x * box.w, y: box.y + l.y * box.h, w: l.w * box.w, h: l.h * box.h,
        hyperlink: { slide: to, tooltip: `Go to slide ${to}` }, altText: 'Link to another slide',
      })
    }
    for (const c of s.cards) {
      slide.addText(
        [
          { text: cardHeading(c.html), options: { bold: true, fontSize: 14, color: INK, breakLine: true } },
          { text: 'Live card: open the HTML deck to play it.', options: { fontSize: 10, color: MUTED } },
        ],
        {
          x: box.x + c.x * box.w, y: box.y + c.y * box.h, w: c.w * box.w, h: c.h * box.h,
          shape: pptx.ShapeType.roundRect, rectRadius: 0.1, fill: { color: CARD }, line: { color: INK, width: 1.5 },
          fontFace: firstFont(theme.fonts.ui), align: 'center', valign: 'middle', margin: 8,
        },
      )
    }
    slide.addNotes(`${s.title}\nFrom the board "${title}".${s.cards.length ? ' Its cards play in the HTML deck.' : ''}`)
  }
  return (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer
}

/** Draws the SVG on a canvas at 1.5× for a crisp picture on a projector. */
export const browserRasterize: Rasterize = (svg, w, h, background = '#f5f0e6') =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const k = 1.5
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(w * k)
      canvas.height = Math.round(h * k)
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('no canvas'))
      ctx.fillStyle = background
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error('could not draw the slide'))
    img.src = slideImage({ svg })
  })
