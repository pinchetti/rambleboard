import { parseLoose, parseOp, tokenize } from '../src/parse'

describe('tokenize', () => {
  it('keeps quoted strings whole and handles escapes', () => {
    expect(tokenize('add "Too \\"many\\" emails" in Email')).toEqual([
      { v: 'add', quoted: false },
      { v: 'Too "many" emails', quoted: true },
      { v: 'in', quoted: false },
      { v: 'Email', quoted: false },
    ])
  })
  it('accepts curly quotes from dictation', () => {
    expect(tokenize('title “Hello”')?.[1]).toEqual({ v: 'Hello', quoted: true })
  })
  it('returns null on an open quote', () => {
    expect(tokenize('add "oops')).toBeNull()
  })
})

describe('parseOp', () => {
  it('parses every operation in the spec', () => {
    expect(parseOp('add #new1 "Too many newsletters" in "Email"')).toEqual({
      ok: true,
      op: { kind: 'add', text: 'Too many newsletters', category: 'Email', alias: '#new1' },
    })
    expect(parseOp('add "Plain"')).toEqual({ ok: true, op: { kind: 'add', text: 'Plain', category: undefined, alias: undefined } })
    expect(parseOp('category "Email"')).toEqual({ ok: true, op: { kind: 'category', name: 'Email' } })
    expect(parseOp('move #4 to "Social media"')).toEqual({ ok: true, op: { kind: 'move', ref: '#4', category: 'Social media' } })
    expect(parseOp('rename #2 "Instagram"')).toEqual({ ok: true, op: { kind: 'rename', ref: '#2', text: 'Instagram' } })
    expect(parseOp('merge #7 into #2')).toEqual({ ok: true, op: { kind: 'merge', ref: '#7', into: '#2' } })
    expect(parseOp('tick #3')).toEqual({ ok: true, op: { kind: 'tick', ref: '#3' } })
    expect(parseOp('untick #3')).toEqual({ ok: true, op: { kind: 'untick', ref: '#3' } })
    expect(parseOp('remove #3')).toEqual({ ok: true, op: { kind: 'remove', ref: '#3' } })
    expect(parseOp('title "What we\'re dealing with"')).toEqual({ ok: true, op: { kind: 'title', text: "What we're dealing with" } })
  })
  it('rejects malformed lines with a reason', () => {
    for (const bad of ['add Too many', 'tick 3', 'merge #1 #2', 'add #2 "x"', 'move #1 "x"', 'dance #1', '', 'add "x" in']) {
      const r = parseOp(bad)
      expect(r.ok, bad).toBe(false)
    }
  })
})

describe('parseLoose (typed input)', () => {
  it('turns "Category: text" into an add', () => {
    expect(parseLoose('Money: chasing invoices')).toEqual({
      ok: true,
      op: { kind: 'add', text: 'chasing invoices', category: 'Money' },
    })
  })
  it('turns plain text into an add in the default category', () => {
    expect(parseLoose('booking calls', 'Admin')).toEqual({ ok: true, op: { kind: 'add', text: 'booking calls', category: 'Admin' } })
  })
  it('treats a sentence starting with a verb as an item', () => {
    const r = parseLoose('remove clutter from my inbox')
    expect(r.ok && r.op.kind).toBe('add')
  })
  it('still runs real commands', () => {
    expect(parseLoose('tick #2')).toEqual({ ok: true, op: { kind: 'tick', ref: '#2' } })
  })
})
