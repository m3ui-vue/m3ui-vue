import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MSwipeActions, { type SwipeAction } from '../components/MSwipeActions.vue'

const wrappers: VueWrapper[] = []
afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount())
  document.body.innerHTML = ''
})

const wait = (ms = 600) => new Promise((r) => setTimeout(r, ms))

// happy-dom has no layout: the row is 300px wide, the start actions 80px, the end actions 160px
function mockLayout(root: Element) {
  Object.defineProperty(root, 'offsetWidth', { value: 300, configurable: true })
  const start = root.querySelector('[data-swipe-side="start"]')
  const end = root.querySelector('[data-swipe-side="end"]')
  if (start) Object.defineProperty(start, 'offsetWidth', { value: 80, configurable: true })
  if (end) Object.defineProperty(end, 'offsetWidth', { value: 160, configurable: true })
}

const archive = vi.fn()
const del = vi.fn()
const actions = (): SwipeAction[] => [
  { label: 'Archive', icon: 'archive', color: 'tertiary', side: 'start', onClick: archive },
  { label: 'Delete', icon: 'delete', color: 'error', onClick: del },
  { label: 'Snooze', icon: 'schedule' },
]

function setup(props: Record<string, unknown> = {}, attachTo: Element = document.body) {
  const w = mount(MSwipeActions, {
    props: { actions: actions(), ...props },
    slots: { default: () => h('div', { class: 'row' }, [h('a', { href: '#', class: 'link' }, 'Row')]) },
    attachTo,
  })
  wrappers.push(w)
  mockLayout(w.element)
  return w
}

const content = (w: VueWrapper) => w.element.firstElementChild as HTMLElement

// Slowly (well under the 125px/s fling velocity) and still moving when released: position decides
async function slowDrag(el: Element, dx: number, opts: { up?: boolean; type?: string } = {}) {
  const pointerType = opts.type ?? 'touch'
  el.dispatchEvent(new PointerEvent('pointerdown', { clientX: 150, clientY: 10, button: 0, pointerId: 1, pointerType, bubbles: true }))
  const steps = 10
  for (let i = 1; i <= steps; i++) {
    await wait(60)
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 150 + (dx * i) / steps, clientY: 10, pointerId: 1, pointerType }))
  }
  if (opts.up !== false) window.dispatchEvent(new PointerEvent('pointerup', { clientX: 150 + dx, clientY: 10, pointerId: 1, pointerType }))
}

async function flick(el: Element, dx: number) {
  el.dispatchEvent(new PointerEvent('pointerdown', { clientX: 150, clientY: 10, button: 0, pointerId: 1, pointerType: 'touch', bubbles: true }))
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 150 + dx / 2, clientY: 10, pointerId: 1 }))
  await wait(10)
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 150 + dx, clientY: 10, pointerId: 1 }))
  window.dispatchEvent(new PointerEvent('pointerup', { clientX: 150 + dx, clientY: 10, pointerId: 1 }))
}

describe('MSwipeActions', () => {
  it('renders the actions as buttons after the content, each on its side, the outermost first', () => {
    const w = setup()
    const start = w.findAll('[data-swipe-side="start"] button')
    const end = w.findAll('[data-swipe-side="end"] button')
    const label = (b: { find: (s: string) => { text: () => string } }) => b.find('.m3-swipe-action__label').text()
    expect(start.map(label)).toEqual(['Archive'])
    // End side laid out start → end: the first listed (Delete) sits at the outer edge, last in the DOM
    expect(end.map(label)).toEqual(['Snooze', 'Delete'])
    expect(w.element.firstElementChild!.classList.contains('m3-swipe-actions__content')).toBe(true)
    // Key role → its container pair
    expect((end[1]!.element as HTMLElement).style.backgroundColor).toBe('var(--color-error-container)')
    expect((end[1]!.element as HTMLElement).style.color).toBe('var(--color-on-error-container)')
  })

  it('while one side is revealed the other is hidden, so a long swipe never shows it under the stretched side', async () => {
    const w = setup({ fullSwipe: true })
    const start = w.find('[data-swipe-side="start"]').element as HTMLElement
    const end = w.find('[data-swipe-side="end"]').element as HTMLElement
    await slowDrag(content(w), 280, { up: false })
    expect(start.style.visibility).toBe('')
    expect(end.style.visibility).toBe('hidden')
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }))
  })

  it('a drag past half the actions snaps open on that side', async () => {
    const w = setup()
    await slowDrag(content(w), -100)
    expect(w.emitted('update:open')?.[0]).toEqual(['end'])
    await wait()
    expect(content(w).style.transform).toBe('translateX(-160px)')
  })

  it('a short drag springs back closed', async () => {
    const w = setup()
    await slowDrag(content(w), -50)
    await wait()
    expect(w.emitted('update:open')).toBeUndefined()
    expect(content(w).style.transform).toBe('')
  })

  it('a quick flick opens even from a short drag (velocity)', async () => {
    const w = setup()
    await flick(content(w), -30)
    expect(w.emitted('update:open')?.[0]).toEqual(['end'])
    await wait()
    expect(content(w).style.transform).toBe('translateX(-160px)')
  })

  it('a flick back closes an open row', async () => {
    const w = setup()
    await w.setProps({ open: 'end' })
    await wait()
    expect(w.emitted('update:open')?.[0]).toEqual(['end'])
    await flick(content(w), 30)
    expect(w.emitted('update:open')?.[1]).toEqual([null])
  })

  it('opens on the start side by swiping towards the end', async () => {
    const w = setup()
    await slowDrag(content(w), 60)
    await wait()
    expect(w.emitted('update:open')?.[0]).toEqual(['start'])
    expect(content(w).style.transform).toBe('translateX(80px)')
  })

  it('resists past the actions (rubber band) when there is no full swipe', async () => {
    const w = setup()
    await slowDrag(content(w), -260, { up: false })
    const x = Number(/translateX\((-?[\d.]+)px\)/.exec(content(w).style.transform)![1])
    expect(x).toBeLessThan(-160)
    expect(x).toBeGreaterThan(-252)
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 0, clientY: 10, pointerId: 1 }))
    await wait()
    expect(content(w).style.transform).toBe('translateX(-160px)')
  })

  it('does not move towards a side without actions', async () => {
    const w = setup({ actions: [{ label: 'Delete', icon: 'delete' }] })
    await slowDrag(content(w), 100, { up: false })
    expect(content(w).style.transform).toBe('')
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 250, clientY: 10, pointerId: 1 }))
  })

  it('a full swipe arms the first action, then commits it', async () => {
    del.mockClear()
    const w = setup({ fullSwipe: 'end' })
    await slowDrag(content(w), -230, { up: false })
    await nextTick()
    const side = w.find('[data-swipe-side="end"]')
    expect(side.attributes('data-armed')).toBe('')
    expect(side.findAll('button')[1]!.attributes('data-primary')).toBe('')
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: -80, clientY: 10, pointerId: 1 }))
    await wait(700)
    expect(del).toHaveBeenCalledTimes(1)
    expect(w.emitted('full-swipe')?.[0]).toEqual(['end'])
    expect(w.emitted('action')?.[0]?.[1]).toBe('end')
    // Not removed by the parent: it slides back
    await wait(700)
    expect(content(w).style.transform).toBe('')
    expect(side.attributes('data-armed')).toBeUndefined()
  })

  it('backing off below the threshold disarms it', async () => {
    del.mockClear()
    const w = setup({ fullSwipe: true })
    await slowDrag(content(w), -230, { up: false })
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 10, pointerId: 1 }))
    await nextTick()
    expect(w.find('[data-swipe-side="end"]').attributes('data-armed')).toBeUndefined()
    await wait(120)
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 50, clientY: 10, pointerId: 1 }))
    await wait()
    expect(del).not.toHaveBeenCalled()
    expect(w.emitted('update:open')?.[0]).toEqual(['end'])
  })

  it('a full swipe needs fullSwipe on that side', async () => {
    del.mockClear()
    const w = setup({ fullSwipe: 'start' })
    await slowDrag(content(w), -230)
    await wait(700)
    expect(del).not.toHaveBeenCalled()
    expect(content(w).style.transform).toBe('translateX(-160px)')
  })

  it('clicking an action runs it, emits it and closes', async () => {
    archive.mockClear()
    const w = setup({ open: 'start' })
    await w.find('[data-swipe-side="start"] button').trigger('click')
    expect(archive).toHaveBeenCalledTimes(1)
    expect(w.emitted('action')?.[0]?.[0]).toMatchObject({ label: 'Archive' })
    expect(w.emitted('update:open')?.[0]).toEqual([null])
  })

  it('v-model:open animates to the side and back', async () => {
    const open = ref<'start' | 'end' | null>(null)
    const Host = defineComponent(() => () => h(MSwipeActions, {
      actions: actions(),
      open: open.value,
      'onUpdate:open': (v: 'start' | 'end' | null) => { open.value = v },
    }, { default: () => h('div', 'Row') }))
    const w = mount(Host, { attachTo: document.body })
    wrappers.push(w)
    mockLayout(w.element)
    open.value = 'start'
    await nextTick()
    await wait()
    expect(content(w).style.transform).toBe('translateX(80px)')
    open.value = null
    await nextTick()
    await wait()
    expect(content(w).style.transform).toBe('')
    // A swipe updates the model
    await slowDrag(content(w), -100)
    expect(open.value).toBe('end')
  })

  it('closes when another row of the group opens, unless it opted out', async () => {
    const a = setup({ open: 'end' })
    const b = setup()
    const c = setup({ open: 'end', group: false })
    await b.setProps({ open: 'start' })
    expect(a.emitted('update:open')?.[0]).toEqual([null])
    expect(c.emitted('update:open')).toBeUndefined()
    expect(b.emitted('update:open')?.[0]).toEqual(['start'])
    // A drag closes the others as it starts (and a tap outside closes any open row, grouped or not)
    await slowDrag(content(a), -100)
    expect(b.emitted('update:open')?.[1]).toEqual([null])
  })

  it('closes on a tap outside', async () => {
    const w = setup({ open: 'end' })
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(w.emitted('update:open')?.[0]).toEqual([null])
  })

  it('closes when its scroll container scrolls', async () => {
    const scroller = document.createElement('div')
    document.body.appendChild(scroller)
    const w = setup({ open: 'end' }, scroller)
    scroller.dispatchEvent(new Event('scroll'))
    expect(w.emitted('update:open')?.[0]).toEqual([null])
  })

  it('a tap on the content of an open row closes it instead of clicking', async () => {
    const onClick = vi.fn()
    const w = mount(MSwipeActions, {
      props: { actions: actions(), open: 'end' },
      slots: { default: () => h('button', { class: 'inner', onClick }, 'Row') },
      attachTo: document.body,
    })
    wrappers.push(w)
    await w.find('.inner').trigger('click')
    expect(onClick).not.toHaveBeenCalled()
    expect(w.emitted('update:open')?.[0]).toEqual([null])
  })

  it('a mouse drag works, and a plain click still clicks', async () => {
    const onClick = vi.fn()
    const w = mount(MSwipeActions, {
      props: { actions: actions() },
      slots: { default: () => h('button', { class: 'inner', onClick }, 'Row') },
      attachTo: document.body,
    })
    wrappers.push(w)
    mockLayout(w.element)
    const inner = w.find('.inner').element
    // 2px of jitter is under the mouse slop: still a click
    inner.dispatchEvent(new PointerEvent('pointerdown', { clientX: 150, clientY: 10, button: 0, pointerId: 1, pointerType: 'mouse', bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 152, clientY: 10, pointerId: 1, pointerType: 'mouse' }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 152, clientY: 10, pointerId: 1, pointerType: 'mouse' }))
    await w.find('.inner').trigger('click')
    expect(onClick).toHaveBeenCalledTimes(1)
    await slowDrag(inner, -100, { type: 'mouse' })
    // The click that ends a drag is swallowed
    await w.find('.inner').trigger('click')
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(w.emitted('update:open')?.[0]).toEqual(['end'])
  })

  it('a vertical move is left to scrolling', async () => {
    const w = setup()
    const el = content(w)
    el.dispatchEvent(new PointerEvent('pointerdown', { clientX: 150, clientY: 10, button: 0, pointerId: 1, pointerType: 'touch', bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 155, clientY: 40, pointerId: 1 }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 40, pointerId: 1 }))
    expect(el.style.transform).toBe('')
  })

  it('mirrors in right to left: a drag to the right reveals the end side', async () => {
    const host = document.createElement('div')
    host.setAttribute('dir', 'rtl')
    document.body.appendChild(host)
    const w = setup({}, host)
    await slowDrag(content(w), 100)
    expect(w.emitted('update:open')?.[0]).toEqual(['end'])
    await wait()
    expect(content(w).style.transform).toBe('translateX(160px)')
  })

  it('disabled: no swipe, actions inert', async () => {
    const w = setup({ disabled: true })
    await slowDrag(content(w), -100)
    expect(w.emitted('update:open')).toBeUndefined()
    expect(w.find('[data-swipe-side="end"]').attributes('inert')).toBeDefined()
  })

  it('keyboard: focusing an action opens its side, Escape closes and returns focus to the content', async () => {
    const w = setup()
    const btn = w.findAll('[data-swipe-side="end"] button')[0]!.element as HTMLButtonElement
    btn.focus()
    await nextTick()
    expect(w.emitted('update:open')?.[0]).toEqual(['end'])
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(w.emitted('update:open')?.[1]).toEqual([null])
    expect(document.activeElement).toBe(w.find('.link').element)
  })

  it('keyboard: tabbing out of the row closes it', async () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    const w = setup()
    const btn = w.find('[data-swipe-side="start"] button').element as HTMLButtonElement
    btn.focus()
    expect(w.emitted('update:open')?.[0]).toEqual(['start'])
    outside.focus()
    expect(w.emitted('update:open')?.[1]).toEqual([null])
  })

  it('slot actions get close / progress / armed', async () => {
    const w = mount(MSwipeActions, {
      props: { fullSwipe: true },
      slots: {
        default: () => h('div', 'Row'),
        'end-actions': (p: { close: () => void; progress: number; armed: boolean }) =>
          h('button', { class: 'custom', 'data-armed': String(p.armed), 'data-progress': p.progress.toFixed(2), onClick: p.close }, 'Custom'),
      },
      attachTo: document.body,
    })
    wrappers.push(w)
    mockLayout(w.element)
    await slowDrag(content(w), -80, { up: false })
    await nextTick()
    // 80px minus the 8px touch slop, of 160px
    expect(w.find('.custom').attributes('data-progress')).toBe('0.45')
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 70, clientY: 10, pointerId: 1 }))
    await slowDrag(content(w), -240)
    await nextTick()
    expect(w.find('.custom').attributes('data-armed')).toBe('true')
    await wait(700)
    expect(w.emitted('full-swipe')?.[0]).toEqual(['end'])
  })
})
