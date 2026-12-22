// @vitest-environment jsdom
/** Slice 16: controls that match the style. Spec: docs/controls.spec.md */
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { CHALKS, controlsOf, dress, dressButton } from '../src/controls'
import { BUILT_IN, validTheme } from '../src/theme'

const page = () => {
  const d = new JSDOM(readFileSync('index.html', 'utf8')).window.document
  dress(d.body)
  return d
}
const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe('icons on the controls (REQ-001, REQ-008)', () => {
  it('every button and menu of the page has one, and keeps its words and tooltip', () => {
    const d = page()
    const buttons = [...d.querySelectorAll<HTMLElement>('header button, header summary, #pages button, #input button')]
    expect(buttons.length).toBeGreaterThan(18)
    for (const b of buttons) {
      expect(b.classList.contains('btn'), b.id).toBe(true)
      expect(b.querySelector('.bi svg')?.getAttribute('aria-hidden'), b.id).toBe('true')
      expect(b.querySelector('.bt')?.textContent?.trim(), b.id).toBeTruthy()
    }
    expect(d.getElementById('undo')!.title).toBe('Undo (Z)')
    for (const id of ['template', 'board-mode', 'listen', 'style']) expect(d.getElementById(id)!.closest('.sel')?.querySelector('.bi svg'), id).toBeTruthy()
  })
  it('buttons made later, like the answers to a suggestion, differ too', () => {
    const d = page()
    const [a, b] = ['One', 'Two'].map((t) => Object.assign(d.createElement('button'), { textContent: t }))
    dressButton(a)
    dressButton(b)
    expect(a.dataset.c).not.toBe(b.dataset.c)
    expect([a.textContent, a.querySelector('.bi')]).toEqual(['One', null])
  })
  it('dressing twice changes nothing', () => {
    const d = page()
    const before = d.body.innerHTML
    dress(d.body)
    expect(d.body.innerHTML).toBe(before)
  })
})

describe('chalk (REQ-002, REQ-007)', () => {
  it('no two sticks alike, and neighbours differ in colour', () => {
    const all = [...page().querySelectorAll<HTMLElement>('.btn, .sel')]
    const kinds = all.map((b) => `${b.dataset.c}/${b.dataset.v}`)
    expect(new Set(kinds).size).toBe(kinds.length)
    for (let i = 1; i < all.length; i++) expect(all[i].dataset.c).not.toBe(all[i - 1].dataset.c)
  })
  it('dark words read on every colour, even where the stick darkens', () => {
    const css = readFileSync('src/controls.css', 'utf8')
    CHALKS.forEach((c, i) => {
      expect(css).toContain(`[data-c="${i}"] { --chalk: ${c}`)
      const mid = '#' + [1, 3, 5].map((k) => Math.round(parseInt(c.slice(k, k + 2), 16) * 0.86).toString(16).padStart(2, '0')).join('')
      expect(contrast('#201d1a', mid), c).toBeGreaterThan(4.5)
    })
  })
})

describe('which controls a style gets (REQ-003 to REQ-006)', () => {
  it('follows its look', () => {
    expect(Object.fromEntries(BUILT_IN.map((t) => [t.name, controlsOf(t)]))).toEqual({
      Rambleboard: 'bubble', Clean: 'clean', Chalkboard: 'chalk', Cyberpunk: 'neon', 'Leather notebook': 'leather',
    })
    expect(controlsOf({ ...BUILT_IN[0], look: { pattern: 'cork', heading: 'postit' } })).toBe('panel')
    expect(controlsOf({ ...BUILT_IN[0], look: undefined })).toBe('plain')
  })
  it('a style file may choose; nonsense is dropped', () => {
    expect(controlsOf(validTheme({ name: 'X', look: { controls: 'neon' } })!)).toBe('neon')
    expect(validTheme({ name: 'X', look: { controls: 'url(evil)' } })!.look).toBeUndefined()
  })
  it('every set is drawn, with its own visible focus or the shared one', () => {
    const css = readFileSync('src/controls.css', 'utf8')
    for (const k of ['plain', 'bubble', 'clean', 'chalk', 'neon', 'leather', 'panel']) expect(css, k).toContain(`[data-controls="${k}"]`)
    expect(css).toMatch(/:focus-visible/)
  })
})
