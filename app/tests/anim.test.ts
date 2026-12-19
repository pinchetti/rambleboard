import { AnimQueue, charsAt, revealSchedule, speedFor, writeDuration, type Task } from '../src/anim'
import { mindmapLayout } from '../src/layout'

describe('write-out timing', () => {
  it('takes 0.4 s per word, spread over the letters', () => {
    expect(writeDuration('Chasing unpaid invoices')).toBe(1200)
    const s = revealSchedule('ab cd')
    expect(charsAt(s, 0)).toBe(0)
    expect(charsAt(s, 200)).toBe(1) // "a"
    expect(charsAt(s, 400)).toBe(3) // "ab "
    expect(charsAt(s, 600)).toBe(4) // "ab c"
    expect(charsAt(s, 800)).toBe(5)
  })
  it('gives a long word the same 0.4 s as a short one', () => {
    const s = revealSchedule('a bookkeeping')
    expect(s[s.length - 1]).toBe(800)
  })
})

function recorder(duration: number, log: string[], name: string): Task {
  return {
    duration,
    begin: () => log.push(`${name}:begin`),
    update: (p) => {
      if (p === 1) log.push(`${name}:done`)
    },
  }
}

describe('AnimQueue', () => {
  it('plays tasks in order, one at a time', () => {
    const q = new AnimQueue()
    const log: string[] = []
    q.push(recorder(400, log, 'word'), recorder(400, log, 'box'))
    q.step(200)
    expect(log).toEqual(['word:begin'])
    q.step(300)
    expect(log).toEqual(['word:begin', 'word:done', 'box:begin'])
    q.step(400)
    expect(log.at(-1)).toBe('box:done')
  })

  it('doubles speed above 3 s of backlog', () => {
    expect(speedFor(3000)).toBe(1)
    expect(speedFor(3001)).toBe(2)
    const q = new AnimQueue()
    for (let i = 0; i < 10; i++) q.push({ duration: 400, update: () => {} }) // 4 s
    q.step(100)
    expect(q.backlog()).toBe(3800) // 100 ms of wall time = 200 ms of animation
  })

  it('snaps the oldest tasks above 8 s so it never falls far behind', () => {
    const q = new AnimQueue()
    const log: string[] = []
    for (let i = 0; i < 30; i++) q.push(recorder(400, log, `t${i}`)) // 12 s
    q.step(0)
    expect(q.backlog()).toBeLessThanOrEqual(8000)
    expect(log).toContain('t0:done')
  })

  it('finishes everything immediately in reduced motion', () => {
    const q = new AnimQueue()
    q.reduced = true
    const log: string[] = []
    q.push(recorder(400, log, 'a'), recorder(400, log, 'b'))
    q.step(16)
    expect(log).toEqual(['a:begin', 'a:done', 'b:begin', 'b:done'])
  })
})

describe('mindmapLayout', () => {
  it('alternates categories right and left and stacks items without overlap', () => {
    const pos = mindmapLayout([
      { key: 'a', items: ['#1', '#2'] },
      { key: 'b', items: ['#3'] },
      { key: 'c', items: ['#4', '#5', '#6'] },
    ])
    expect(pos.get('cat:a')!.side).toBe(1)
    expect(pos.get('cat:b')!.side).toBe(-1)
    expect(pos.get('cat:c')!.side).toBe(1)
    const right = ['#1', '#2', '#4', '#5', '#6'].map((id) => pos.get(id)!.y)
    for (let i = 1; i < right.length; i++) expect(right[i] - right[i - 1]).toBeGreaterThanOrEqual(48)
    expect(pos.get('#3')!.x).toBeLessThan(0)
  })
  it('gives an empty category one row', () => {
    const pos = mindmapLayout([{ key: 'a', items: [] }])
    expect(pos.get('cat:a')!.y).toBe(0)
  })
})
