import { AnimQueue, DRAW_MS, MS_PER_WORD } from '../src/anim'
import { drawTask, fadeTask, writeTask } from '../src/hand'

const stroke = () => ({ style: { visibility: '', strokeDasharray: '' } })

describe('the hand', () => {
  it('writes a word in MS_PER_WORD, then draws its box in DRAW_MS', () => {
    const text = { textContent: 'old' as string | null }
    const box = stroke()
    const q = new AnimQueue()
    q.push(writeTask(text, 'Claude'), drawTask(() => box))
    q.step(1)
    expect(text.textContent).toBe('')
    expect(box.style.visibility).toBe('')
    q.step(MS_PER_WORD / 2 - 1)
    expect(text.textContent).toBe('Cla')
    q.step(MS_PER_WORD / 2)
    expect(text.textContent).toBe('Claude')
    q.step(1)
    expect(box.style.visibility).toBe('visible')
    q.step(DRAW_MS / 2 - 1)
    expect(box.style).toEqual({ visibility: 'visible', strokeDasharray: '0.5 1' })
    q.step(DRAW_MS / 2)
    expect(box.style).toEqual({ visibility: 'visible', strokeDasharray: '' })
    expect(q.length).toBe(0)
  })

  it('takes MS_PER_WORD for each word of a longer label', () => {
    const text = { textContent: '' as string | null }
    const q = new AnimQueue()
    q.push(writeTask(text, 'log in through'))
    q.step(MS_PER_WORD * 2)
    expect(text.textContent?.trim()).toBe('log in')
    q.step(MS_PER_WORD)
    expect(text.textContent).toBe('log in through')
  })

  it('runs begin before writing and reports draw progress', () => {
    const order: string[] = []
    const seen: number[] = []
    const q = new AnimQueue()
    q.push(
      writeTask({ textContent: '' }, 'Users', () => order.push('begin')),
      drawTask(() => stroke(), { progress: (p) => seen.push(p), end: () => order.push('end') }),
    )
    q.step(MS_PER_WORD + DRAW_MS)
    expect(order).toEqual(['begin', 'end'])
    expect(seen[seen.length - 1]).toBe(1)
  })

  it('draws an element created after the task was queued', () => {
    let el: ReturnType<typeof stroke> | undefined
    const q = new AnimQueue()
    q.push(drawTask(() => el))
    el = stroke()
    q.step(DRAW_MS)
    expect(el.style.visibility).toBe('visible')
  })

  it('fades in', () => {
    const icon = { style: { opacity: '0' } }
    const q = new AnimQueue()
    q.push(fadeTask(icon, 300))
    q.step(150)
    expect(icon.style.opacity).toBe('0.5')
    q.step(150)
    expect(icon.style.opacity).toBe('1')
  })
})
