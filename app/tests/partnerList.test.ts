// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { Store, SYNTH_MARK } from '../src/board'
import { ListView } from '../src/list'

describe('insights in the list (REQ-008)', () => {
  it('are marked and set apart from what people said', () => {
    const s = new Store()
    s.applyLine('add "Repair cafe" in "Ideas"', 'model')
    s.apply({ kind: 'add', text: 'All need volunteers', category: 'Ideas', synth: true }, 'model')
    const el = document.createElement('div')
    new ListView(el).render(s.board, null)
    const lis = [...el.querySelectorAll('li')]
    expect(lis[0].classList.contains('synth')).toBe(false)
    expect(lis[1].classList.contains('synth')).toBe(true)
    expect(lis[1].querySelector('.text')!.textContent).toBe(`${SYNTH_MARK} All need volunteers`)
    expect(lis[1].title).toMatch(/model/i)
  })
})
