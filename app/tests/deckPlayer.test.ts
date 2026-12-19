// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { deckPlayer, type ReplayStep } from '../src/deckPlayer'
import { deckHtml } from '../src/slides'
import type { Slide } from '../src/types'

const NS = 'xmlns="http://www.w3.org/2000/svg"'

/** A saved map: title, one category, two items (one ticked), the lines between them. */
function mapSvg(tagged = true): string {
  const k = (key: string) => (tagged ? ` data-key="${key}"` : '')
  const f = (key: string) => (tagged ? ` data-for="${key}"` : '')
  return `<svg ${NS}><g class="conns">
<path class="conn cat" pathLength="1"${f('cat:email')} d="M0 0"/>
<path class="conn item" pathLength="1"${f('#1')} d="M0 0"/>
<path class="conn item" pathLength="1"${f('#2')} d="M0 0"/>
</g><g class="flows"></g><g class="nodes">
<g class="node root"${k('root')}><path class="shape" pathLength="1"/><text class="label root">Growing the shop</text></g>
<g class="node cat"${k('cat:email')}><path class="shape" pathLength="1"/><text class="label cat">Email</text></g>
<g class="node item"${k('#1')}><path class="shape" pathLength="1"/><text class="label item">Too many newsletters</text><path class="tick" pathLength="1"/></g>
<g class="node item unplaced"${k('#9')}><path class="shape" pathLength="1"/><text class="label item">Hidden header</text></g>
<g class="node item"${k('#2')}><path class="shape" pathLength="1"/><text class="label item">Chasing invoices</text></g>
</g></svg>`
}

const canvasSvg = `<svg ${NS}><g class="links">
<g class="link" data-from="S1" data-to="S2"><path class="arrow" pathLength="1" d="M0 0"/><path class="arrowhead"/><text class="label link-label">reads</text></g>
</g><g class="shapes">
<g class="shape box node" data-key="S1"><path class="outline" pathLength="1"/><g class="icon"><path/></g><text class="label node">Claude</text></g>
<g class="shape box node" data-key="S2"><path class="outline" pathLength="1"/><g class="icon"></g><text class="label node">Your files</text></g>
<g class="shape box node" data-key="S3"><path class="outline" pathLength="1"/><g class="icon"></g><text class="label node">Website</text></g>
</g></svg>`

const parse = (markup: string) => new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
const P = deckPlayer()
const stepOf = (steps: ReplayStep[], sel: (el: Element) => boolean, kind?: string) => steps.find((s) => sel(s.el) && (!kind || s.kind === kind))!
const textOf = (root: Element, cls: string) => [...root.querySelectorAll('text')].find((t) => t.closest(`g.${cls}`))!

describe('deck replay: the map', () => {
  const root = parse(mapSvg())
  const steps = P.schedule(root)
  const node = (key: string) => (el: Element) => el.closest(`[data-key="${key}"]`) !== null
  const conn = (key: string) => (el: Element) => el.getAttribute('data-for') === key

  it('writes each label, then draws its box, then the line to it, node after node', () => {
    const order = ['root', 'cat:email', '#1', '#2']
    const writes = order.map((k) => stepOf(steps, node(k), 'write'))
    for (let i = 1; i < writes.length; i++) expect(writes[i].at).toBeGreaterThan(writes[i - 1].at)
    for (const k of order) {
      const w = stepOf(steps, node(k), 'write'), box = stepOf(steps, (el) => node(k)(el) && el.classList.contains('shape'))
      expect(box.at).toBe(w.at + w.dur)
      if (k !== 'root') expect(stepOf(steps, conn(k)).at).toBe(box.at + box.dur)
    }
    // The tick draws once its item's box is there.
    const tick = stepOf(steps, (el) => el.classList.contains('tick'))
    expect(tick.at).toBe(stepOf(steps, conn('#1')).at)
  })

  it('leaves out nodes the layout hid', () => {
    expect(steps.some((s) => node('#9')(s.el))).toBe(false)
  })

  it('starts blank, builds up, and ends exactly as saved', () => {
    P.at(steps, 0)
    expect(textOf(root, 'root').textContent).toBe('')
    const box = root.querySelector('g.root path.shape') as SVGPathElement
    expect(box.style.visibility).toBe('hidden')
    const w = stepOf(steps, node('root'), 'write')
    P.at(steps, w.at + w.dur / 2)
    expect(textOf(root, 'root').textContent!.length).toBeGreaterThan(0)
    expect(textOf(root, 'root').textContent!.length).toBeLessThan('Growing the shop'.length)
    P.at(steps, w.at + w.dur + 140)
    expect(box.style.visibility).toBe('visible')
    expect(box.style.strokeDasharray).toMatch(/^0\.\d+ 1$/)
    P.at(steps, Infinity)
    expect(textOf(root, 'root').textContent).toBe('Growing the shop')
    for (const el of root.querySelectorAll('path')) {
      expect((el as SVGPathElement).style.visibility).toBe('')
      expect((el as SVGPathElement).style.strokeDasharray).toBe('')
    }
  })

  it('pairs lines with nodes by order for slides saved before the tags', () => {
    const old = parse(mapSvg(false))
    const s = P.schedule(old)
    const conns = [...old.querySelectorAll('path.conn')]
    const items = [...old.querySelectorAll('g.node:not(.unplaced) path.shape')]
    // The 2nd line belongs to the 3rd node (the first item), drawn right after its box.
    const box = stepOf(s, (el) => el === items[2]), line = stepOf(s, (el) => el === conns[1])
    expect(line.at).toBe(box.at + box.dur)
  })

  it('plays a big board faster instead of longer', () => {
    const many = Array.from({ length: 60 }, (_, i) => `<g class="node item" data-key="#${i}"><path class="shape" pathLength="1"/><text>Item number ${i} with a few words</text></g>`).join('')
    const s = P.schedule(parse(`<svg ${NS}><g class="conns"></g><g class="nodes">${many}</g></svg>`))
    expect(P.length(s)).toBeLessThanOrEqual(7000.001)
    expect(P.length(s)).toBeGreaterThan(6900)
  })
})

describe('deck replay: the canvas', () => {
  const root = parse(canvasSvg)
  const steps = P.schedule(root)
  const shape = (id: string) => (el: Element) => el.closest(`[data-key="${id}"]`) !== null

  it('draws each box, then writes its label and shows its icon', () => {
    const outline = stepOf(steps, (el) => shape('S1')(el) && el.classList.contains('outline'))
    const label = stepOf(steps, shape('S1'), 'write')
    expect(outline.at).toBe(0)
    expect(label.at).toBe(outline.at + outline.dur)
    expect(stepOf(steps, (el) => shape('S1')(el) && el.classList.contains('icon')).at).toBe(label.at + label.dur)
  })

  it('draws an arrow as soon as both its ends are there, before later boxes finish', () => {
    const arrow = stepOf(steps, (el) => el.classList.contains('arrow'))
    const s2label = stepOf(steps, shape('S2'), 'write')
    const s3outline = stepOf(steps, (el) => shape('S3')(el) && el.classList.contains('outline'))
    expect(arrow.at).toBe(s2label.at + s2label.dur)
    expect(arrow.at).toBeLessThanOrEqual(s3outline.at)
  })
})

describe('the deck file', () => {
  const slides: Slide[] = [
    { id: 'P1', title: 'Map', view: 'map', svg: mapSvg().replace('<g class="conns">', '<style>:root{--ink:#123}</style><g class="conns">'), w: 1600, h: 900, cards: [] },
    { id: 'P2', title: 'Canvas', view: 'canvas', svg: canvasSvg, w: 1600, h: 900, cards: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.3, html: '<h1>Card</h1>' }] },
  ]
  const html = deckHtml('Deck', slides)

  it('carries the pictures as data and the player inline, with nothing to fetch', () => {
    expect(html).toContain('<script type="application/json" id="rb-pics">')
    expect(html).toContain('var RB_PLAYER=(function deckPlayer()')
    expect(html).not.toMatch(/<script[^>]+src=/)
    // A label can't close the script early.
    const evil = deckHtml('x', [{ ...slides[0], svg: '<svg><text></script><script>alert(1)</script></text></svg>' }])
    expect(evil.split('</script>').length).toBe(html.split('</script>').length)
  })

  it('draws the first slide in, finishes on the first press, and moves on with the second', async () => {
    const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://deck.test/' })
    const w = dom.window as unknown as Window & { rbDeck: { playing: number; at: number; next(): void } }
    const doc = w.document
    const host = doc.querySelector('#s1 .pic')!
    const svg = host.shadowRoot!.querySelector('svg')!
    expect(w.rbDeck.playing).toBe(0)
    // Colours and fonts are set on :root, which means nothing inside a shadow root.
    expect(svg.querySelector('style')!.textContent).toBe(':host{--ink:#123}')
    expect(doc.querySelector('#s1 .frame')!.classList.contains('drawing')).toBe(true)
    expect(svg.querySelector('g.root text')!.textContent!.length).toBeLessThan('Growing the shop'.length)
    // Slides not yet shown are kept finished (so printing shows everything).
    const svg2 = doc.querySelector('#s2 .pic')!.shadowRoot!.querySelector('svg')!
    expect(svg2.querySelector('g.shape text')!.textContent).toBe('Claude')

    w.rbDeck.next()
    expect(w.rbDeck.playing).toBe(-1)
    expect(w.rbDeck.at).toBe(0)
    expect(svg.querySelector('g.root text')!.textContent).toBe('Growing the shop')
    w.rbDeck.next()
    expect(w.rbDeck.at).toBe(1)
    expect(w.rbDeck.playing).toBe(1)
    // Cards wait until the picture is drawn.
    expect(doc.querySelector('#s2 .frame')!.classList.contains('drawing')).toBe(true)
    dom.window.close()
  })
})
