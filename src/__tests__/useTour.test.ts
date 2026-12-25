import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref, withDirectives } from 'vue'
import MTourHost from '../components/MTourHost.vue'
import MTourBeacon from '../components/MTourBeacon.vue'
import MTourChecklist from '../components/MTourChecklist.vue'
import { __resetTours, defineTour, onTourEvent, setTourStorage, useTour, type TourEvent } from '../composables/useTour'
import { vTourStep } from '../directives/vTourStep'

let wrappers: VueWrapper[] = []
const put = (c: Parameters<typeof mount>[0], options: object = {}) => {
  const w = mount(c, { attachTo: document.body, ...options })
  wrappers.push(w)
  return w
}
const card = () => document.body.querySelector<HTMLElement>('.m3-tour-card')
const press = (text: string) => [...document.body.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent?.includes(text))!.click()
const stored = () => JSON.parse(localStorage.getItem('m3-tours') ?? '{}')
const unmountAll = () => { wrappers.forEach((w) => w.unmount()); wrappers = [] }

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); __resetTours() })
afterEach(() => { unmountAll(); vi.useRealTimers() })

const steps = [{ id: 'a', title: 'One' }, { id: 'b', title: 'Two' }]

describe('useTour', () => {
  it('starts a tour in the host, drives it, and remembers it was finished', async () => {
    defineTour({ id: 'welcome', steps })
    const events: TourEvent[] = []
    onTourEvent((e) => events.push(e))
    put(MTourHost)
    await flushPromises()
    const tour = useTour()
    expect(tour.start('welcome')).toBe(true)
    await flushPromises()
    expect(card()!.textContent).toContain('One')
    tour.next()
    await flushPromises()
    expect(card()!.textContent).toContain('Two')
    expect(tour.step.value).toBe('b')
    expect(stored().welcome.active.step).toBe('b')
    press('Finish')
    await flushPromises()
    expect(tour.active.value).toBeNull()
    expect(tour.isDone('welcome')).toBe(true)
    expect(stored().welcome).toMatchObject({ seen: true, done: true })
    expect(events.map((e) => e.type)).toEqual(['start', 'step', 'step', 'finish'])
  })

  it('hands its slots on to the tour, with their scope', async () => {
    defineTour({ id: 'w', mode: 'tutorial', steps: [{ title: 'One', advanceOn: () => false, required: true }, { title: 'Two' }] })
    put(MTourHost, { slots: { actions: (s: { waits: boolean }) => h('i', { class: 'mine' }, String(s.waits)) } })
    await flushPromises()
    useTour().start('w')
    await flushPromises()
    expect(document.body.querySelector('.mine')!.textContent).toBe('true')
    useTour().next()
    await flushPromises()
    expect(document.body.querySelector('.mine')!.textContent).toBe('false')
  })

  it('skipped is seen but not done; a new version is neither', async () => {
    defineTour({ id: 'w', steps, version: 1 })
    put(MTourHost)
    await flushPromises()
    const tour = useTour()
    tour.start('w')
    await flushPromises()
    tour.stop()
    expect([tour.isSeen('w'), tour.isDone('w')]).toEqual([true, false])
    defineTour({ id: 'w', steps, version: 2 })
    expect(tour.isSeen('w')).toBe(false)
  })

  it('goes on after a reload; on another page, as a pill', async () => {
    defineTour({ id: 'w', steps })
    localStorage.setItem('m3-tours', JSON.stringify({ w: { active: { step: 'b', path: location.pathname }, at: Date.now() } }))
    put(MTourHost)
    await flushPromises()
    expect(card()!.textContent).toContain('Two')
    unmountAll()

    __resetTours()
    defineTour({ id: 'w', steps })
    localStorage.setItem('m3-tours', JSON.stringify({ w: { active: { step: 'b', path: '/elsewhere' }, at: Date.now() } }))
    put(MTourHost)
    await flushPromises()
    expect(card()).toBeNull()
    expect(document.body.querySelector('.m3-tour-paused')!.textContent).toContain('Two')
    press('Resume')
    await flushPromises()
    expect(card()!.textContent).toContain('Two')
  })

  it('waits for the router to know the page before resuming', async () => {
    defineTour({ id: 'w', steps })
    localStorage.setItem('m3-tours', JSON.stringify({ w: { active: { step: 'b', path: '/orders' }, at: Date.now() } }))
    const at = (path: string) => ({ path, fullPath: path, query: {} })
    const currentRoute = ref(at('/'))
    let go!: () => void
    const isReady = () => new Promise<void>((r) => { go = () => { currentRoute.value = at('/orders'); r() } })
    put(MTourHost, { global: { config: { globalProperties: { $router: { currentRoute, isReady, resolve: at, push: async () => {} } } } } })
    await flushPromises()
    expect(useTour().active.value).toBeNull()
    go()
    await flushPromises()
    expect(document.body.querySelector('.m3-tour-paused')).toBeNull()
    expect(card()!.textContent).toContain('Two')
  })

  it('does not go on from one left long ago', async () => {
    defineTour({ id: 'w', steps })
    localStorage.setItem('m3-tours', JSON.stringify({ w: { active: { step: 'b', path: location.pathname }, at: Date.now() - 3_600_000 } }))
    put(MTourHost)
    await flushPromises()
    expect(useTour().active.value).toBeNull()
  })

  it('starts an automatic tour at a good moment, one per visit, and takes "Not now"', async () => {
    vi.useFakeTimers()
    defineTour({ id: 'one', steps, auto: true })
    defineTour({ id: 'two', steps, auto: true })
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    put(MTourHost)
    await vi.advanceTimersByTimeAsync(3000)
    expect(useTour().active.value).toBeNull()
    input.remove()
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    window.dispatchEvent(new Event('pointerdown'))
    await vi.advanceTimersByTimeAsync(600)
    expect(useTour().active.value).toBeNull()
    await vi.advanceTimersByTimeAsync(1500)
    expect(useTour().active.value).toBe('one')
    await nextTick()
    press('Not now')
    await vi.advanceTimersByTimeAsync(5000)
    expect(useTour().active.value).toBeNull()
    expect(stored().one.until).toBeGreaterThan(Date.now())
    expect(useTour().isSeen('one')).toBe(false)
    unmountAll()

    // The next visit: the other one, the first being put off
    sessionStorage.clear()
    put(MTourHost)
    await vi.advanceTimersByTimeAsync(3000)
    expect(useTour().active.value).toBe('two')
  })

  it('does not start on its own what was already seen', async () => {
    vi.useFakeTimers()
    defineTour({ id: 'one', steps, auto: true })
    localStorage.setItem('m3-tours', JSON.stringify({ one: { seen: true, at: 1 } }))
    put(MTourHost)
    await vi.advanceTimersByTimeAsync(3000)
    expect(useTour().active.value).toBeNull()
  })

  it('keeps the records in a storage of the app\'s, waiting for it', async () => {
    const save = vi.fn()
    let give!: (r: object) => void
    setTourStorage({ load: () => new Promise((r) => { give = r as typeof give }), save })
    defineTour({ id: 'w', steps })
    put(MTourHost)
    await flushPromises()
    expect(useTour().ready.value).toBe(false)
    give({ w: { seen: true, done: true, at: 1 } })
    await flushPromises()
    expect(useTour().isDone('w')).toBe(true)
    useTour().reset('w')
    expect(save).toHaveBeenLastCalledWith({})
    expect(localStorage.getItem('m3-tours')).toBeNull()
  })

  it('beacon: opens on click only, and is gone once read', async () => {
    const mountIt = () => put(MTourBeacon, { props: { id: 'export', title: 'Export', content: 'To PDF' }, slots: { default: () => h('button', 'Menu') } })
    const w = mountIt()
    await flushPromises()
    expect(card()).toBeNull()
    await w.find('.m3-tour-beacon__dot').trigger('click')
    await flushPromises()
    expect(card()!.textContent).toContain('To PDF')
    press('Got it')
    await flushPromises()
    expect(w.find('.m3-tour-beacon__dot').exists()).toBe(false)
    unmountAll()
    const again = mountIt()
    await flushPromises()
    expect(again.find('.m3-tour-beacon__dot').exists()).toBe(false)
  })

  it('checklist: counts what is done, starts the tours, and tells when it is complete', async () => {
    defineTour({ id: 'orders', steps: [{ title: 'Orders' }] })
    put(MTourHost)
    const w = put(MTourChecklist, { props: { items: [{ id: 'orders', title: 'Take an order' }, { id: 'menu', title: 'Load the menu', done: true }] } })
    await flushPromises()
    expect(w.text()).toContain('1 of 2 done')
    await w.findAll('li button')[0]!.trigger('click')
    await flushPromises()
    expect(card()!.textContent).toContain('Orders')
    press('Finish')
    await flushPromises()
    expect(w.text()).toContain('2 of 2 done')
    expect(w.emitted('complete')).toHaveLength(1)
  })

  it('v-tour-step names the element', async () => {
    const w = put({ render: () => withDirectives(h('p'), [[vTourStep, 'new-order']]) })
    expect(w.find('p').attributes('data-tour')).toBe('new-order')
  })
})
