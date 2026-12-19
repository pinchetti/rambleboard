import { Store } from '../src/board'
import { deckHtml, slideImage } from '../src/slides'
import type { NewSlide, Slide } from '../src/types'

const svg = (label: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><text>${label}</text></svg>`
const newSlide = (title: string, cards: NewSlide['cards'] = []): NewSlide => ({ title, view: 'map', svg: svg(title), w: 1600, h: 900, cards })

describe('slides on the board', () => {
  it('saves slides with fresh ids, renames and removes them, all undoable', () => {
    const s = new Store()
    expect(s.apply({ kind: 'slide', slide: newSlide('Intake') }, 'person').created).toBe('P1')
    expect(s.apply({ kind: 'slide', slide: newSlide('Overview') }, 'person').created).toBe('P2')
    s.apply({ kind: 'slidetitle', ref: 'p2', title: 'The big picture' }, 'person')
    expect(s.board.slides.map((x) => x.title)).toEqual(['Intake', 'The big picture'])
    expect(s.applyLine('remove P1', 'person').ok).toBe(true)
    expect(s.board.slides.map((x) => x.id)).toEqual(['P2'])
    s.undo()
    expect(s.board.slides.map((x) => x.id)).toEqual(['P1', 'P2'])
    expect(s.apply({ kind: 'slide', slide: newSlide('Next') }, 'person').created).toBe('P3')
  })

  it('only people save or remove slides', () => {
    const s = new Store()
    expect(s.apply({ kind: 'slide', slide: newSlide('x') }, 'model').ok).toBe(false)
    s.apply({ kind: 'slide', slide: newSlide('x') }, 'person')
    expect(s.applyLine('remove P1', 'model').ok).toBe(false)
    expect(s.applyLine('remove P9', 'person').error).toBe('remove: no such slide P9')
  })
})

describe('deck export', () => {
  const slides: Slide[] = [
    { ...newSlide('Intake <draft>'), id: 'P1' },
    { ...newSlide('Drawing', [{ x: 0.5, y: 0.1, w: 0.4, h: 0.44, html: '<p>card</p><script>fetch("https://x")</script>' }]), id: 'P2', view: 'canvas' },
  ]
  const html = deckHtml('Clinic 14 Jan', slides)

  it('has one section per slide, numbered, with escaped titles', () => {
    expect(html.match(/<section class="slide"/g)).toHaveLength(2)
    expect(html).toContain('2 / 2')
    expect(html).toContain('Intake &lt;draft&gt;')
    expect(html).not.toContain('Intake <draft>')
  })

  it('places cards over the picture in sandboxed, no-network frames', () => {
    expect(html).toContain('<iframe sandbox="allow-scripts" style="left:50.000%;top:10.000%;width:640px;height:396px"')
    expect(html).toContain("default-src &#39;none&#39;".replace(/&#39;/g, "'"))
  })

  it('loads nothing from the network', () => {
    const outside = html.replace(/srcdoc="[^"]*"/g, '')
    expect(outside).not.toMatch(/(src|href)="https?:/)
    expect(outside).not.toMatch(/@import|url\(http/)
  })

  it('keeps each slide picture self-contained', () => {
    expect(slideImage(slides[0]).startsWith('data:image/svg+xml')).toBe(true)
    expect(decodeURIComponent(slideImage(slides[0]).split(',')[1])).toBe(slides[0].svg)
  })

  it('prints one slide per page', () => {
    expect(html).toMatch(/@media print\{[^]*break-after:page/)
  })
})
