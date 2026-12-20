// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { applyOp, emptyBoard, labelOf, labels, linksTo, Store, unlinkAll } from '../src/board'
import { addPage, deckSlides, deckToSave, loadDeck, movePage, newDeck, removePage } from '../src/deck'
import { deckHtml } from '../src/slides'
import type { Board, Slide } from '../src/types'

const shot = (id: string, title = id): Slide => ({ id, title, view: 'map', svg: `<svg xmlns="http://www.w3.org/2000/svg"><text>${title}</text></svg>`, w: 1600, h: 900, cards: [] })
const ids = (d: { pages: { id: string }[] }) => d.pages.map((p) => p.id)

function withItems(title: string, ...texts: string[]): Board {
  let b = emptyBoard(title)
  for (const t of texts) b = applyOp(b, { kind: 'add', text: t, category: 'Work' }, 'person').board
  return b
}

describe('the deck: every slide is a board', () => {
  it('turns an older board and its picture slides into pages, the board open last', () => {
    const old = { ...emptyBoard('Shop'), slides: [shot('P1'), shot('P2')], nextSlide: 3 }
    const d = loadDeck(null, old)
    expect(ids(d)).toEqual(['P1', 'P2', 'P3'])
    expect(d.pages[0].board).toBeNull()
    expect(d.pages[0].shots[0].page).toBe('P1')
    expect(d.current).toBe('P3')
    expect(d.pages[2].board!.slides).toEqual([])
    expect(d.nextPage).toBe(4)
  })

  it('reloads a saved deck with the open board taken from the board save', () => {
    const d = newDeck(emptyBoard('One'))
    addPage(d, emptyBoard('Two'))
    const saved = JSON.parse(JSON.stringify(deckToSave(d)))
    expect(saved.pages[0].board).toBeNull()
    const back = loadDeck(saved, withItems('One', 'fresh item'))
    expect(back.current).toBe('P1')
    expect(back.pages[0].board!.items[0].text).toBe('fresh item')
    expect(back.pages[1].board!.title).toBe('Two')
    expect(back.nextPage).toBe(3)
  })

  it('puts a new slide after the open one, and slides made from it in the order they were made', () => {
    const d = newDeck(emptyBoard('Overview'))
    const end = addPage(d, emptyBoard('End'))
    const a = addPage(d, emptyBoard('A'), 'P1')
    const b = addPage(d, emptyBoard('B'), 'P1')
    expect(ids(d)).toEqual(['P1', a.id, b.id, end.id])
    // A plain new slide from the overview goes after its family too.
    const plain = addPage(d, emptyBoard('Plain'))
    expect(ids(d)).toEqual(['P1', a.id, b.id, plain.id, end.id])
  })

  it('moves a slide by dropping it on another', () => {
    const d = newDeck(emptyBoard('A'))
    addPage(d, emptyBoard('B'))
    d.current = 'P2'
    addPage(d, emptyBoard('C'))
    expect(ids(d)).toEqual(['P1', 'P2', 'P3'])
    movePage(d, 'P1', 2)
    expect(ids(d)).toEqual(['P2', 'P3', 'P1'])
  })

  it('removes a slide, the links to it on other slides, and never the last board', () => {
    const d = newDeck(emptyBoard('Overview'))
    const a = addPage(d, emptyBoard('A'), 'P1')
    const sub = (d.current = a.id, addPage(d, emptyBoard('Under A'), a.id))
    d.current = 'P1'
    // A closed slide that links to A.
    const other = addPage(d, applyOp(withItems('Other', 'see A'), { kind: 'pagelink', ref: '#1', page: a.id }, 'person').board)
    expect(other.board!.items[0].link).toBe(a.id)
    expect(removePage(d, a.id)).toEqual({ ok: true })
    expect(other.board!.items[0].link).toBeUndefined()
    expect(d.pages.find((p) => p.id === sub.id)!.from).toBe('P1')
    const lone = newDeck(emptyBoard())
    expect(removePage(lone, 'P1').ok).toBe(false)
  })

  it('opens a neighbour when the open slide is removed', () => {
    const d = newDeck(emptyBoard('A'))
    addPage(d, emptyBoard('B'))
    expect(removePage(d, 'P1')).toEqual({ ok: true, open: 'P2' })
  })

  it('lists every picture in page order, tagged with its page', () => {
    const d = newDeck(emptyBoard('A'))
    d.pages[0].shots = [shot('P1'), shot('P1d')]
    addPage(d, emptyBoard('B')).shots = [shot('P2')]
    expect(deckSlides(d).map((s) => [s.id, s.page])).toEqual([['P1', 'P1'], ['P1d', 'P1'], ['P2', 'P2']])
  })
})

describe('labels that open a slide', () => {
  it('links items, headings and shapes, and unlinks them', () => {
    let b = withItems('Overview', 'Email')
    b = applyOp(b, { kind: 'shape', shape: { kind: 'box', x: 0, y: 0, w: 100, h: 60 } }, 'person').board
    b = applyOp(b, { kind: 'label', ref: 'S1', text: 'Claude' }, 'person').board
    for (const ref of ['#1', 'cat:work', 'S1']) {
      const r = applyOp(b, { kind: 'pagelink', ref, page: 'p2' }, 'person')
      expect(r.ok, r.error).toBe(true)
      b = r.board
    }
    expect(linksTo(b, 'P2')).toEqual(['#1', 'cat:work', 'S1'])
    b = applyOp(b, { kind: 'pagelink', ref: '#1', page: null }, 'person').board
    expect(b.items[0].link).toBeUndefined()
  })

  it('knows every label kind in one place', () => {
    let b = withItems('Overview', 'Email')
    b = applyOp(b, { kind: 'shape', shape: { kind: 'box', x: 0, y: 0, w: 100, h: 60 } }, 'person').board
    b = applyOp(b, { kind: 'shape', shape: { kind: 'box', x: 200, y: 0, w: 100, h: 60 } }, 'person').board
    b = applyOp(b, { kind: 'label', ref: 'S1', text: 'Claude' }, 'person').board
    b = applyOp(b, { kind: 'pagelink', ref: 'cat:work', page: 'P2' }, 'person').board
    expect(labels(b).map((l) => l.ref)).toEqual(['#1', 'cat:work', 'S1'])
    expect(labelOf(b, 'cat:work')).toEqual({ ref: 'cat:work', text: 'Work', link: 'P2' })
    expect(labelOf(b, 'S1')).toEqual({ ref: 'S1', text: 'Claude' })
    expect(labelOf(b, 'S2')).toBeNull() // a shape with no text isn't a label yet
    expect(labelOf(b, 'root')).toBeNull()
    const c = structuredClone(b)
    unlinkAll(c, 'P2')
    expect(linksTo(c, 'P2')).toEqual([])
  })

  it('refuses the model, unknown labels and bad slide ids', () => {
    const b = withItems('Overview', 'Email')
    expect(applyOp(b, { kind: 'pagelink', ref: '#1', page: 'P2' }, 'model').ok).toBe(false)
    expect(applyOp(b, { kind: 'pagelink', ref: '#7', page: 'P2' }, 'person').ok).toBe(false)
    expect(applyOp(b, { kind: 'pagelink', ref: 'cat:nope', page: 'P2' }, 'person').ok).toBe(false)
    expect(applyOp(b, { kind: 'pagelink', ref: '#1', page: 'slide two' }, 'person').ok).toBe(false)
  })

  it('a link is undoable like any change', () => {
    const s = new Store(withItems('Overview', 'Email'))
    s.apply({ kind: 'pagelink', ref: '#1', page: 'P2' }, 'person')
    s.undo()
    expect(s.board.items[0].link).toBeUndefined()
  })

  it('each slide keeps its own undo history when another is opened', () => {
    const s = new Store(emptyBoard('One'))
    expect(s.apply({ kind: 'add', text: 'a', category: 'Work' }, 'person').ok).toBe(true)
    const kept = s.board
    const one = s.swap(emptyBoard('Two'))
    expect(s.undo()).toBe(false)
    s.swap(kept, one)
    expect(s.undo()).toBe(true)
    expect(s.board.items).toEqual([])
  })
})

describe('the exported deck follows links', () => {
  it('clicking a linked label shows the first picture of its slide', async () => {
    const over: Slide = {
      ...shot('P1', 'Overview'),
      page: 'P1',
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><g class="nodes"><g class="node item linked" data-key="#1" data-link="P2"><path class="shape" pathLength="1"/><text class="label item">Email</text></g></g></svg>',
    }
    const html = deckHtml('Deck', [over, { ...shot('P3', 'Other'), page: 'P3' }, { ...shot('P2', 'Email'), page: 'P2' }])
    expect(html).toContain('data-page="P2"')
    const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://deck.test/' })
    const w = dom.window as unknown as { rbDeck: { at: number }; document: Document }
    const host = w.document.querySelector('#s1 .pic') as HTMLElement
    const label = (host.shadowRoot ?? host).querySelector('[data-link]')!
    label.dispatchEvent(new w.document.defaultView!.MouseEvent('click', { bubbles: true, composed: true }))
    expect(w.rbDeck.at).toBe(2)
    expect(dom.window.location.hash).toBe('#s3')
  })
})
