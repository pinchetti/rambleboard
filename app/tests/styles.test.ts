import { describe, expect, it, vi } from 'vitest'
import { deckTheme, StyleLibrary, styleFileName, type Shelf } from '../src/styles'
import { BUILT_IN, DEFAULT_THEME, forCards, type Theme } from '../src/theme'

function shelf(start: unknown = []): Shelf & { kept: Theme[][] } {
  const kept: Theme[][] = []
  return { kept, read: () => kept.at(-1) ?? start, write: (t) => void kept.push(structuredClone(t)) }
}

const clinic = { name: 'Offload Clinic', colors: { paper: '#f2efe9', accent: '#cf4329' }, voice: 'Warm, plain.' }
const noGuide = () => Promise.reject(new Error('not expected'))

describe('the style library', () => {
  it('starts with the built-in styles and skips anything odd that was kept', () => {
    const lib = new StyleLibrary(shelf([clinic, { name: '' }, 'junk', null]), noGuide)
    expect(lib.all().map((t) => t.name)).toEqual([...BUILT_IN.map((t) => t.name), 'Offload Clinic'])
    expect(new StyleLibrary(shelf('not a list'), noGuide).all()).toHaveLength(BUILT_IN.length)
  })

  it('an imported style with a built-in name takes its place', async () => {
    const s = shelf()
    const lib = new StyleLibrary(s, noGuide)
    await lib.import('clean.style.json', JSON.stringify({ name: 'Clean', colors: { paper: '#000000' } }))
    expect(lib.all().filter((t) => t.name === 'Clean')).toHaveLength(1)
    expect(lib.byName('Clean')!.colors.paper).toBe('#000000')
    expect(s.kept.at(-1)!.map((t) => t.name)).toEqual(['Clean'])
  })

  it('re-importing a style replaces the old copy', async () => {
    const s = shelf([clinic])
    const lib = new StyleLibrary(s, noGuide)
    await lib.import('c.json', JSON.stringify({ ...clinic, voice: 'Short.' }))
    expect(lib.all().filter((t) => t.name === 'Offload Clinic').map((t) => t.voice)).toEqual(['Short.'])
  })

  it('refuses a JSON file that is not a style, and keeps nothing', async () => {
    const s = shelf()
    const lib = new StyleLibrary(s, noGuide)
    await expect(lib.import('notes.json', '{"hello": 1}')).rejects.toThrow('notes.json is not a Rambleboard style file')
    await expect(lib.import('broken.JSON', '{')).rejects.toThrow('not a Rambleboard style file')
    expect(s.kept).toEqual([])
  })

  it('sends any other file to the model as a style guide, and says so', async () => {
    const read = vi.fn(async () => clinic)
    const note = vi.fn()
    const lib = new StyleLibrary(shelf(), read)
    const t = await lib.import('design.md', '# Our brand', note)
    expect(read).toHaveBeenCalledWith('# Our brand')
    expect(note).toHaveBeenCalledWith('reading design.md for colours, fonts and voice…')
    expect(t.name).toBe('Offload Clinic')
    expect(lib.find('the offload clinic style')?.name).toBe('Offload Clinic')
  })

  it('reports a guide the model could not read or turn into a style', async () => {
    await expect(new StyleLibrary(shelf(), () => Promise.reject(new Error('offline'))).import('a.md', 'x')).rejects.toThrow(
      'could not read the style guide: offline',
    )
    await expect(new StyleLibrary(shelf(), async () => ({})).import('a.md', 'x')).rejects.toThrow('the style guide gave no usable style')
  })

  it('a new voice on an imported style is kept for next time; on a built-in it is not', () => {
    const s = shelf([clinic])
    const lib = new StyleLibrary(s, noGuide)
    const t = lib.withVoice(lib.byName('Offload Clinic')!, '  Short and kind.  ')
    expect(t.voice).toBe('Short and kind.')
    expect(s.kept.at(-1)![0].voice).toBe('Short and kind.')
    expect(new StyleLibrary(s, noGuide).byName('Offload Clinic')!.voice).toBe('Short and kind.')
    const clean = lib.withVoice(lib.byName('Clean')!, 'Crisp.')
    expect(clean.voice).toBe('Crisp.')
    expect(s.kept).toHaveLength(1)
    expect(lib.withVoice(t, '').voice).toBeUndefined()
  })
})

describe('a style in the deck', () => {
  it('the default look without a voice is no style; with a voice it is kept', () => {
    expect(deckTheme(DEFAULT_THEME)).toBeUndefined()
    expect(deckTheme({ ...DEFAULT_THEME, voice: 'Plain.' })?.voice).toBe('Plain.')
    expect(deckTheme(BUILT_IN[1])).toBe(BUILT_IN[1])
  })

  it('names its file', () => {
    expect(styleFileName({ ...DEFAULT_THEME, name: 'Offload Clinic!' })).toBe('offload-clinic.style.json')
  })

  it('is described to the card model, and the default look not at all', () => {
    expect(forCards(undefined)).toBe('')
    const words = forCards({ ...DEFAULT_THEME, name: 'X', voice: 'Warm.' })
    expect(words).toContain(`page ${DEFAULT_THEME.colors.paper}`)
    expect(words).toMatch(/Voice: Warm\.$/)
  })
})
