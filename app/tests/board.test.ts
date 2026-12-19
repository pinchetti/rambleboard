import { applyOp, emptyBoard, LineStream, Store } from '../src/board'

describe('applyOp', () => {
  it('adds items with stable, never-reused ids and creates categories', () => {
    const s = new Store()
    s.applyLine('add "A" in "Email"', 'model')
    s.applyLine('add "B"', 'model')
    expect(s.board.items.map((i) => [i.id, i.category])).toEqual([
      ['#1', 'email'],
      ['#2', 'other'],
    ])
    s.applyLine('remove #2', 'person')
    s.applyLine('add "C"', 'model')
    expect(s.board.items.map((i) => i.id)).toEqual(['#1', '#3'])
  })

  it('refuses a remove from the model', () => {
    const s = new Store()
    s.applyLine('add "A"', 'model')
    const r = s.applyLine('remove #1', 'model')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/only people/)
    expect(s.board.items).toHaveLength(1)
  })

  it('refuses stale ids instead of guessing', () => {
    const s = new Store()
    s.applyLine('add "A"', 'model')
    s.applyLine('add "B"', 'model')
    s.applyLine('merge #2 into #1', 'model')
    const r = s.applyLine('tick #2', 'model')
    expect(r.ok).toBe(false)
    expect(r.error).toBe('tick: stale: #2 was merged into #1')
    expect(s.board.items[0].notes).toEqual(['B'])
  })

  it('refuses duplicates and empty text', () => {
    const s = new Store()
    s.applyLine('add "Chasing invoices"', 'model')
    expect(s.applyLine('add "chasing  invoices!"', 'model').error).toMatch(/duplicate of #1/)
  })

  it('never mutates the board it was given', () => {
    const b = emptyBoard()
    const frozen = JSON.stringify(b)
    applyOp(b, { kind: 'add', text: 'x' }, 'model')
    expect(JSON.stringify(b)).toBe(frozen)
  })

  it('records who ticked', () => {
    const s = new Store()
    s.applyLine('add "A"', 'model')
    s.applyLine('tick #1', 'model')
    expect(s.board.items[0]).toMatchObject({ ticked: true, tickedBy: 'model' })
    s.applyLine('untick #1', 'person')
    expect(s.board.items[0]).toMatchObject({ ticked: false, tickedBy: undefined })
  })
})

describe('Store undo/redo', () => {
  it('undoes model and person operations on one stack', () => {
    const s = new Store()
    s.applyLine('add "A"', 'model')
    s.applyLine('tick #1', 'person')
    s.undo()
    expect(s.board.items[0].ticked).toBe(false)
    s.undo()
    expect(s.board.items).toHaveLength(0)
    expect(s.undo()).toBe(false)
    s.redo()
    s.redo()
    expect(s.board.items[0].ticked).toBe(true)
  })

  it('a refused operation does not touch history', () => {
    const s = new Store()
    s.applyLine('add "A"', 'model')
    s.applyLine('remove #1', 'model')
    s.undo()
    expect(s.board.items).toHaveLength(0)
  })
})

describe('LineStream', () => {
  it('applies each line the moment its newline arrives', () => {
    const s = new Store()
    const ls = new LineStream(s)
    ls.push('add #new1 "Too many news')
    expect(s.board.items).toHaveLength(0)
    ls.push('letters" in "Email"\ntick #ne')
    expect(s.board.items).toHaveLength(1)
    expect(s.board.items[0].ticked).toBe(false)
    ls.push('w1\n')
    expect(s.board.items[0].ticked).toBe(true)
  })

  it('skips bad lines and keeps going', () => {
    const s = new Store()
    const ls = new LineStream(s)
    ls.push('add "A"\nremove #1\nnonsense\nadd "B"')
    ls.end()
    expect(s.board.items.map((i) => i.text)).toEqual(['A', 'B'])
    expect(ls.errors.map((e) => e.line)).toEqual(['remove #1', 'nonsense'])
  })
})

describe('"tick that" target', () => {
  it('is the last item added, changed or ticked, by a person or the model', () => {
    const s = new Store()
    s.applyLine('add "Inbox chaos" in "Email"', 'model')
    s.applyLine('add "Instagram posting" in "Social"', 'model')
    expect(s.lastTouched).toBe('#2')
    s.applyLine('rename #1 "Inbox chaos every morning"', 'model')
    expect(s.lastTouched).toBe('#1')
    s.applyLine('tick #2', 'person')
    expect(s.lastTouched).toBe('#2')
  })

  it('follows a merge to the surviving item', () => {
    const s = new Store()
    s.applyLine('add "Newsletters" in "Email"', 'model')
    s.applyLine('add "Too many emails" in "Email"', 'model')
    s.applyLine('merge #1 into #2', 'model')
    expect(s.lastTouched).toBe('#2')
  })

  it('follows what a person selects, but only real items', () => {
    const s = new Store()
    s.applyLine('add "A" in "X"', 'model')
    s.applyLine('add "B" in "X"', 'model')
    s.touch('#1')
    expect(s.lastTouched).toBe('#1')
    s.touch('#99')
    expect(s.lastTouched).toBe('#1')
  })

  it('is empty after undo takes the item away, instead of pointing at nothing', () => {
    const s = new Store()
    s.applyLine('add "A" in "X"', 'model')
    s.undo()
    expect(s.lastTouched).toBeUndefined()
  })

  it('is not changed by canvas edits', () => {
    const s = new Store()
    s.applyLine('add "A" in "X"', 'model')
    s.applyLine('node "Claude" icon=model', 'model')
    expect(s.lastTouched).toBe('#1')
  })
})
