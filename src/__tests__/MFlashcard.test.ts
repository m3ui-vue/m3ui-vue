import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MFlashcard from '../components/MFlashcard.vue'
import MFlashcardDeck from '../components/MFlashcardDeck.vue'
import type { FlashcardItem, FlashcardRateEvent } from '../components/MFlashcardDeck.vue'

const finishAll = (el: Element) => el.querySelectorAll('*').forEach((n) => (n as HTMLElement).getAnimations?.().forEach((a) => a.finish()))

function drag(el: Element, dx: number, opts: { steps?: number; dt?: number } = {}) {
  const steps = opts.steps ?? 6
  const dt = opts.dt ?? 16
  let t = 1000
  el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, button: 0, pointerType: 'touch', bubbles: true }))
  for (let i = 1; i <= steps; i++) {
    t += dt
    const ev = new PointerEvent('pointermove', { pointerId: 1, clientX: 100 + (dx * i) / steps, clientY: 100, pointerType: 'touch', bubbles: true })
    Object.defineProperty(ev, 'timeStamp', { value: t })
    el.dispatchEvent(ev)
  }
  el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 100 + dx, clientY: 100, pointerType: 'touch', bubbles: true }))
}

describe('MFlashcard', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('shows both faces and flips on click and on Space (v-model:flipped)', async () => {
    const w = mount(MFlashcard, { props: { front: 'Mitochondria', back: 'Powerhouse of the cell' }, attachTo: document.body })
    expect(w.text()).toContain('Mitochondria')
    expect(w.text()).toContain('Powerhouse of the cell')
    expect(w.attributes('aria-pressed')).toBe('false')
    await w.trigger('click')
    expect(w.emitted('update:flipped')![0]).toEqual([true])
    expect(w.attributes('aria-pressed')).toBe('true')
    // The visible face is the back: the front is hidden from screen readers
    expect(w.findAll('.m3-flashcard-face')[0]!.attributes('aria-hidden')).toBe('true')
    await w.trigger('keydown', { key: ' ' })
    expect(w.emitted('update:flipped')![1]).toEqual([false])
    await w.setProps({ flipped: true })
    expect((w.vm as unknown as { flipped: boolean }).flipped).toBe(true)
  })

  it('takes slots for the faces', () => {
    const w = mount(MFlashcard, { slots: { front: '<b class="f">E = mc²</b>', back: '<i class="b">Einstein</i>' } })
    expect(w.find('.f').exists()).toBe(true)
    expect(w.find('.b').exists()).toBe(true)
  })

  it('marks known / unknown with the arrow keys and a swipe, and springs back from a short drag', async () => {
    const w = mount(MFlashcard, { props: { front: 'a', back: 'b' }, attachTo: document.body })
    Object.defineProperty(w.element, 'offsetWidth', { value: 300 })
    await w.trigger('keydown', { key: 'ArrowRight' })
    finishAll(w.element)
    await Promise.resolve(); await nextTick()
    await vi.waitFor(() => expect(w.emitted('mark')?.[0]).toEqual(['known']))

    drag(w.element, -200)
    finishAll(w.element)
    await vi.waitFor(() => expect(w.emitted('mark')?.[1]).toEqual(['unknown']))

    // A short slow drag: no mark, no click (no flip) after it
    drag(w.element, 40, { dt: 100 })
    w.element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    finishAll(w.element)
    await nextTick()
    expect(w.emitted('mark')).toHaveLength(2)
    expect(w.emitted('update:flipped')).toBeUndefined()
  })

  it('a vertical drag is left to the page', () => {
    const w = mount(MFlashcard, { props: { front: 'a' }, attachTo: document.body })
    const el = w.element
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, button: 0, bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 102, clientY: 160, bubbles: true }))
    el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 200, clientY: 160, bubbles: true }))
    expect((w.find('.m3-flashcard-mover').element as HTMLElement).style.transform).toBe('')
  })
})

const cards: FlashcardItem[] = [
  { id: 1, front: 'H', back: 'Hydrogen' },
  { id: 2, front: 'He', back: 'Helium' },
  { id: 3, front: 'Li', back: 'Lithium' },
]

describe('MFlashcardDeck', () => {
  afterEach(() => { document.body.innerHTML = '' })

  async function answer(w: ReturnType<typeof mount>, label: string) {
    await w.find('.m3-flashcard').trigger('click')
    const btn = w.findAll('button').find((b) => b.text().includes(label))!
    await btn.trigger('click')
    finishAll(w.element)
    await vi.waitFor(() => expect(true).toBe(true))
    await new Promise((r) => setTimeout(r, 0))
    await nextTick()
  }

  it('shows answer buttons after flipping, emits ratings and requeues Again', async () => {
    const w = mount(MFlashcardDeck, { props: { cards, hint: (r: string) => (r === 'easy' ? '4 d' : undefined) }, attachTo: document.body })
    expect(w.text()).toContain('Show answer')
    expect(w.text()).toContain('0 of 3')
    await w.find('.m3-flashcard').trigger('click')
    expect(w.text()).toContain('Again')
    expect(w.text()).toContain('Easy')
    expect(w.text()).toContain('4 d')
    // Flip back for the helper, which flips again
    await w.find('.m3-flashcard').trigger('click')

    await answer(w, 'Again')
    let ev = w.emitted('rate')!.at(-1)![0] as FlashcardRateEvent
    expect(ev.card.id).toBe(1)
    expect(ev.rating).toBe('again')
    expect(w.text()).toContain('Helium')
    await answer(w, 'Good')
    await answer(w, 'Easy')
    // Card 1 comes back after the other two (the queue was shorter than the gap)
    expect(w.text()).toContain('Hydrogen')
    expect(w.text()).toContain('2 of 3')
    await answer(w, 'Hard')
    ev = w.emitted('rate')!.at(-1)![0] as FlashcardRateEvent
    expect(ev).toMatchObject({ rating: 'hard', attempt: 2 })
    const summary = w.emitted('complete')![0]![0] as { counts: Record<string, number> }
    expect(summary.counts).toEqual({ again: 1, hard: 1, good: 1, easy: 1 })
    expect(w.text()).toContain('Deck complete')
    expect(w.emitted('update:index')!.map((e) => e[0])).toEqual([1, 2, 3])
  })

  it('undoes the last answer and answers with number keys', async () => {
    const w = mount(MFlashcardDeck, { props: { cards, ratings: ['again', 'good'] }, attachTo: document.body })
    await w.find('.m3-flashcard').trigger('click')
    await w.find('.m3-flashcard-deck').trigger('keydown', { key: '2' })
    finishAll(w.element)
    await new Promise((r) => setTimeout(r, 0))
    await nextTick()
    expect((w.emitted('rate')![0]![0] as FlashcardRateEvent).rating).toBe('good')
    expect(w.text()).toContain('Helium')
    await w.find('[aria-label="Undo"]').trigger('click')
    expect(w.text()).toContain('Hydrogen')
    expect(w.text()).toContain('0 of 3')
  })
})
