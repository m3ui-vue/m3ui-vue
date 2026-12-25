import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, reactive, ref } from 'vue'
import MTour, { type TourStep } from '../components/MTour.vue'

const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))
const settled = () => new Promise((r) => setTimeout(r, 700))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let wrapper: VueWrapper | null = null
const targets: HTMLElement[] = []

/** A laid-out element at a given place (happy-dom has no layout) */
function target(id: string, rect = { left: 100, top: 100, width: 80, height: 40 }) {
  const el = document.createElement('button')
  el.id = id
  document.body.appendChild(el)
  const at = { ...rect }
  el.getBoundingClientRect = () => ({ ...at, right: at.left + at.width, bottom: at.top + at.height, x: at.left, y: at.top, toJSON() {} }) as DOMRect
  el.getClientRects = () => [el.getBoundingClientRect()] as unknown as DOMRectList
  targets.push(el)
  return { el, at }
}
const tooltip = () => document.body.querySelector<HTMLElement>('.m3-tour-card')
const ring = () => document.body.querySelector<HTMLElement>('.m3-tour-ring')
const scrim = () => document.body.querySelector<HTMLElement>('.m3-tour-scrim')

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  targets.splice(0).forEach((el) => el.remove())
})

describe('MTour', () => {
  it('dims the page around the target, left alone, by default', async () => {
    const { el } = target('a')
    target('b')
    const steps: TourStep[] = [{ target: '#a', title: 'One', content: 'First' }, { target: '#b', title: 'Two', content: 'Second' }]
    wrapper = mount(MTour, { props: { modelValue: true, steps }, attachTo: document.body })
    await nextTick()
    await nextTick()
    expect(scrim()).not.toBeNull()
    expect(el.className).toBe('')
    expect(el.getAttribute('style')).toBeNull()
    expect(ring()!.style.display).toBe('')
    expect(tooltip()!.textContent).toContain('First')
  })

  it('follows v-model:step and reports Next through it', async () => {
    target('a')
    target('b')
    const steps: TourStep[] = [{ target: '#a', title: 'One', content: 'First' }, { target: '#b', title: 'Two', content: 'Second' }]
    wrapper = mount(MTour, { props: { modelValue: true, steps, step: 1 }, attachTo: document.body })
    await nextTick()
    expect(tooltip()!.textContent).toContain('Second')
    await wrapper.setProps({ step: 0 })
    expect(tooltip()!.textContent).toContain('First')
    const next = [...tooltip()!.querySelectorAll('button')].find((b) => b.textContent?.includes('Next'))!
    next.click()
    expect(wrapper.emitted('update:step')).toEqual([[1]])
  })

  it('interactive: no scrim, the target left alone, a ring that follows it as it moves', async () => {
    const { el, at } = target('a')
    wrapper = mount(MTour, { props: { modelValue: true, interactive: true, steps: [{ target: () => document.getElementById('a'), title: 'One', content: 'First' }] }, attachTo: document.body })
    await nextTick()
    await frame()
    await frame()
    expect(scrim()).toBeNull()
    expect(el.className).toBe('')
    await settled()
    expect(ring()!.style.left).toBe('96px')
    expect(ring()!.style.width).toBe('88px')
    at.left = 300
    await frame()
    await frame()
    expect(ring()!.style.left).toBe('296px')
    // Clicking outside doesn't close it
    document.body.click()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('without a target found, sits on its placement side of the viewport and draws no ring', async () => {
    wrapper = mount(MTour, { props: { modelValue: true, interactive: true, steps: [{ target: '#missing', title: 'One', content: 'First', placement: 'bottom' }] }, attachTo: document.body })
    await nextTick()
    await frame()
    await frame()
    // 16px over the bottom edge, 220 being the height assumed without layout
    expect(tooltip()!.style.transform).toContain(`${window.innerHeight - 220 - 16}px)`)
    expect(ring()!.style.display).toBe('none')
  })

  it('takes its text and buttons from slots', async () => {
    target('a')
    wrapper = mount(MTour, {
      props: { modelValue: true, steps: [{ target: '#a', title: 'One', content: 'First' }] },
      slots: {
        content: ({ step, index }: { step: TourStep; index: number }) => h('p', { class: 'mine' }, `${index}:${step.title}`),
        actions: ({ close }: { close: () => void }) => h('button', { class: 'leave', onClick: close }, 'Leave'),
      },
      attachTo: document.body,
    })
    await nextTick()
    expect(tooltip()!.querySelector('.mine')!.textContent).toBe('0:One')
    expect(tooltip()!.textContent).not.toContain('Finish')
    tooltip()!.querySelector<HTMLElement>('.leave')!.click()
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  const open = (steps: TourStep[], props: Record<string, unknown> = {}, global = {}) => {
    wrapper = mount(MTour, { props: { modelValue: true, steps, ...props }, attachTo: document.body, global })
    return wrapper
  }
  const button = (text: string) => [...document.body.querySelectorAll<HTMLElement>('.m3-tour-card button, .m3-tour-paused button')].find((b) => b.textContent?.includes(text))
  const text = () => tooltip()?.textContent ?? ''

  /** As much of vue-router as a tour uses */
  function fakeRouter(start: string) {
    const parse = (p: string) => ({ path: p.split('?')[0]!, fullPath: p, query: Object.fromEntries(new URLSearchParams(p.split('?')[1] ?? '')) })
    const currentRoute = ref(parse(start))
    const router = {
      currentRoute,
      resolve: (to: string) => parse(to),
      pushed: [] as string[],
      onPush: () => {},
      async push(to: string) { this.pushed.push(to); await wait(5); currentRoute.value = parse(to); this.onPush() },
    }
    return { router, global: { mocks: { $router: router }, config: { globalProperties: { $router: router } } } }
  }

  it('goes to the step\'s route, waits for its target there, and comes back', async () => {
    target('a')
    const { router, global } = fakeRouter('/home?tab=1')
    router.onPush = () => { if (router.currentRoute.value.path === '/orders') setTimeout(() => target('b'), 60) }
    open([{ target: '#a', title: 'Home', content: 'A' }, { route: '/orders', target: '#b', title: 'Orders', content: 'B' }], {}, global)
    await nextTick()
    button('Next')!.click()
    await wait(30)
    // Still the step before while the page and the target get ready
    expect(router.pushed).toEqual(['/orders'])
    expect(text()).toContain('Home')
    await wait(200)
    expect(text()).toContain('Orders')
    button('Previous')!.click()
    await wait(100)
    expect(router.pushed).toEqual(['/orders', '/home?tab=1'])
    expect(text()).toContain('Home')
  })

  it('pauses when the user goes to another page, and resumes when they come back', async () => {
    target('a')
    const { router, global } = fakeRouter('/orders')
    open([{ route: '/orders', target: '#a', title: 'Orders' }], {}, global)
    await nextTick()
    await router.push('/other')
    await nextTick()
    await nextTick()
    expect(wrapper!.emitted('update:paused')).toEqual([[true]])
    expect(document.body.querySelector('.m3-tour-paused')!.textContent).toContain('Orders')
    await router.push('/orders')
    await nextTick()
    await nextTick()
    expect(wrapper!.emitted('update:paused')).toEqual([[true], [false]])
  })

  it('follows the user to the step of the page they went to', async () => {
    target('a')
    const { router, global } = fakeRouter('/one')
    open([{ route: '/one', title: 'One' }, { route: '/two', title: 'Two' }, { route: '/three', title: 'Three' }], { onRouteLeave: 'follow' }, global)
    await nextTick()
    await router.push('/three')
    await nextTick()
    await nextTick()
    expect(text()).toContain('Three')
  })

  it('awaits beforeEnter and afterLeave, in order', async () => {
    const log: string[] = []
    open([
      { title: 'One', afterLeave: async () => { await wait(10); log.push('left one') } },
      { title: 'Two', beforeEnter: async () => { log.push('entering two'); await wait(10); target('late') }, target: '#late' },
    ])
    await nextTick()
    button('Next')!.click()
    await wait(120)
    expect(log).toEqual(['left one', 'entering two'])
    expect(text()).toContain('Two')
    expect(wrapper!.emitted('missing')).toBeUndefined()
  })

  it('a step hook that throws does not strand the tour', async () => {
    const { vi } = await import('vitest')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    open([{ title: 'One' }, { title: 'Two', beforeEnter: () => { throw new Error('no') } }])
    await nextTick()
    button('Next')!.click()
    await wait(30)
    expect(text()).toContain('Two')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it('passes over a missing target, and does not go back to it', async () => {
    open([{ title: 'One' }, { target: '#nope', title: 'Two', onMissing: 'skip' }, { title: 'Three' }])
    await nextTick()
    button('Next')!.click()
    await nextTick()
    await nextTick()
    expect(text()).toContain('Three')
    expect(wrapper!.emitted('missing')).toHaveLength(1)
    button('Previous')!.click()
    await nextTick()
    expect(text()).toContain('One')
  })

  it('leaves out steps whose `when` is false, also from the count', async () => {
    open([{ title: 'One' }, { title: 'Admins', when: () => false }, { title: 'Three' }])
    await nextTick()
    expect(text()).toContain('1 / 2')
    button('Next')!.click()
    await nextTick()
    expect(text()).toContain('Three')
    expect(button('Finish')).toBeTruthy()
  })

  it('branches by choice and goes back the way it came', async () => {
    open([
      { id: 'role', title: 'Who are you?', choices: [{ label: 'Waiter', next: 'waiter' }, { label: 'Cashier', next: 'cashier' }] },
      { id: 'waiter', title: 'Tables', next: null },
      { id: 'cashier', title: 'Payments' },
    ])
    await nextTick()
    button('Cashier')!.click()
    await nextTick()
    expect(text()).toContain('Payments')
    expect((wrapper!.emitted('choose')![0] as [{ choice: { label: string } }])[0].choice.label).toBe('Cashier')
    button('Previous')!.click()
    await nextTick()
    expect(text()).toContain('Who are you?')
    button('Waiter')!.click()
    await nextTick()
    button('Finish')!.click()
    expect(wrapper!.emitted('finish')).toHaveLength(1)
  })

  it('advances on a click on the target, not on Next', async () => {
    const { el } = target('a')
    open([{ target: '#a', title: 'Click it', advanceOn: 'click' }, { title: 'Good' }], { mode: 'tutorial' })
    await nextTick()
    expect(button('Next')).toBeUndefined()
    expect(button('Skip step')).toBeTruthy()
    document.body.click()
    await wait(550)
    expect(text()).toContain('Click it')
    el.click()
    await wait(550)
    expect(text()).toContain('Good')
  })

  it('advances when a condition is met, passing over what is already done', async () => {
    const state = reactive({ name: '', alerts: true })
    open([
      { title: 'Name', advanceOn: () => !!state.name },
      { title: 'Alerts', advanceOn: () => state.alerts },
      { title: 'End' },
    ], { mode: 'tutorial' })
    await nextTick()
    expect(text()).toContain('Name')
    state.name = 'Ana'
    await wait(600)
    expect(text()).toContain('End')
    // Going back to one already done: a Next button instead of leaping forward again
    button('Previous')!.click()
    await nextTick()
    expect(text()).toContain('Name')
    expect(button('Next')).toBeTruthy()
  })

  it('required: no skipping it while it waits, but next() and doing it move on', async () => {
    const state = reactive({ open: false, saved: false })
    open([
      { title: 'Open', advanceOn: () => state.open, required: true },
      { title: 'Save', advanceOn: () => state.saved, required: true },
      { title: 'End' },
    ], { mode: 'tutorial' })
    await nextTick()
    // Nothing left in the footer, so no footer
    expect(button('Skip step')).toBeUndefined()
    expect(button('Next')).toBeUndefined()
    expect(tooltip()!.querySelector('.justify-between.mt-4')).toBeNull()
    expect(tooltip()!.querySelector('[aria-label="Close"]')).toBeTruthy()
    state.open = true
    await wait(600)
    expect(text()).toContain('Save')
    expect(button('Skip step')).toBeUndefined()
    // Back to one already met
    button('Previous')!.click()
    await nextTick()
    expect(text()).toContain('Open')
    expect(button('Next')).toBeTruthy()
    // Undone there: it waits again
    state.open = false
    await nextTick()
    await nextTick()
    expect(button('Next')).toBeUndefined()
    const vm = wrapper!.vm as unknown as { next(): void }
    vm.next()
    await nextTick()
    await nextTick()
    expect(text()).toContain('Save')
    vm.next()
    await nextTick()
    await nextTick()
    expect(text()).toContain('End')
  })

  it('required: focus lost with the button goes to the card, not to its X', async () => {
    open([{ title: 'One' }, { title: 'Do it', advanceOn: () => false, required: true }], { mode: 'tutorial' })
    await nextTick()
    button('Next')!.focus()
    button('Next')!.click()
    await nextTick()
    await nextTick()
    await nextTick()
    expect(text()).toContain('Do it')
    expect(document.activeElement).toBe(tooltip())
  })

  it('jumping back forgets the steps after it', async () => {
    open([{ id: 'a', title: 'One' }, { title: 'Two' }, { id: 'c', title: 'Three' }, { title: 'Four' }], {})
    const vm = wrapper!.vm as unknown as { goTo(s: string | number): void }
    const go = async (s: string | number) => { vm.goTo(s); await nextTick(); await nextTick() }
    const press = async (b: string) => { button(b)!.click(); await nextTick(); await nextTick() }
    await nextTick()
    await press('Next')
    await press('Next')
    await press('Next')
    await go('c')
    expect(text()).toContain('Three')
    await press('Previous')
    expect(text()).toContain('Two')
    await press('Next')
    await go('a')
    expect(text()).toContain('One')
    expect(button('Previous')).toBeUndefined()
    // Forward it still leaves a trace
    await go(3)
    await press('Previous')
    expect(text()).toContain('One')
  })

  it('jumping back to a step that was never shown does not lead forward again', async () => {
    const done = ref(true)
    open([{ id: 'a', title: 'One', advanceOn: () => done.value }, { title: 'Two' }, { title: 'Three' }], { mode: 'tutorial' })
    await nextTick()
    await nextTick()
    expect(text()).toContain('Two')
    button('Next')!.click()
    await nextTick()
    await nextTick()
    done.value = false
    ;(wrapper!.vm as unknown as { goTo(s: string): void }).goTo('a')
    await nextTick()
    await nextTick()
    expect(text()).toContain('One')
    expect(button('Previous')).toBeUndefined()
    expect(button('Skip step')).toBeTruthy()
  })

  it('tells the actions slot whether the step waits', async () => {
    const ok = ref(false)
    wrapper = mount(MTour, {
      props: { modelValue: true, mode: 'tutorial', steps: [{ title: 'One', advanceOn: () => ok.value }, { title: 'Two' }] },
      slots: { actions: (s: { waits: boolean; prev: () => void }) => h('button', { class: 'mine', onClick: s.prev }, String(s.waits)) },
      attachTo: document.body,
    })
    await nextTick()
    const mine = () => document.body.querySelector<HTMLElement>('.mine')!
    expect(mine().textContent).toBe('true')
    ok.value = true
    await wait(600)
    expect(mine().textContent).toBe('false')
    // Back to it, already met
    mine().click()
    await nextTick()
    expect(text()).toContain('One')
    expect(mine().textContent).toBe('false')
  })

  it('shows the hint only after a while', async () => {
    open([{ title: 'One', hint: 'Look up' }], { hintAfter: 60 })
    await nextTick()
    expect(text()).not.toContain('Look up')
    await wait(90)
    expect(text()).toContain('Look up')
  })

  it('says how it was left, apart from finishing', async () => {
    open([{ title: 'One' }, { title: 'Two' }])
    await nextTick()
    scrim()!.click()
    expect((wrapper!.emitted('skip')![0] as [{ reason: string; index: number }])[0]).toMatchObject({ reason: 'scrim', index: 0 })
    expect(wrapper!.emitted('finish')).toBeUndefined()
  })

  it('traps focus and gives it back; a tutorial leaves it alone', async () => {
    const { el } = target('opener')
    el.focus()
    open([{ title: 'One' }, { title: 'Two' }])
    await wait(20)
    expect(document.activeElement?.textContent).toContain('Next')
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await nextTick()
    expect(text()).toContain('Two')
    await wrapper!.setProps({ modelValue: false })
    await nextTick()
    expect(document.activeElement).toBe(el)
    await wrapper!.setProps({ modelValue: true, mode: 'tutorial' })
    await wait(20)
    expect(document.activeElement).toBe(el)
  })

  it('finds targets by name, taking the one on screen', async () => {
    const hidden = document.createElement('i')
    hidden.dataset.tour = 'new'
    hidden.getClientRects = () => [] as unknown as DOMRectList
    document.body.appendChild(hidden)
    targets.push(hidden)
    const { el } = target('shown', { left: 200, top: 100, width: 80, height: 40 })
    el.dataset.tour = 'new'
    open([{ target: '@new', title: 'New' }])
    await settled()
    expect(ring()!.style.left).toBe('196px')
  })
})
