import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MTransformBox, { type TransformBoxValue, type TransformEvent } from '../components/MTransformBox.vue'
import { boxCorners } from '../composables/transformGeometry'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

function setup(props: Record<string, unknown> = {}, initial: Partial<TransformBoxValue> = {}, slots: Record<string, () => unknown> = {}) {
  const value = ref<TransformBoxValue>({ x: 100, y: 100, width: 200, height: 100, rotation: 0, ...initial })
  const events: [string, TransformEvent][] = []
  const log = (n: string) => (e: TransformEvent) => events.push([n, e])
  const active = ref(true)
  const Parent = defineComponent({
    setup: () => () => h('div', { id: 'canvas', style: 'position: relative' }, [
      h('p', { id: 'elsewhere' }, 'x'),
      h(MTransformBox, {
        active: active.value,
        'onUpdate:active': (v: boolean) => (active.value = v),
        modelValue: value.value,
        'onUpdate:modelValue': (v: TransformBoxValue) => (value.value = v),
        onTransformStart: log('start'), onTransform: log('change'), onTransformEnd: log('end'),
        ...props,
      }, { default: () => h('span', { id: 'inside' }, 'content'), ...slots }),
    ]),
  })
  wrapper = mount(Parent, { attachTo: document.body })
  const el = wrapper.find('.m3-transform-box').element as HTMLElement
  const canvas = wrapper.find('#canvas').element as HTMLElement
  // happy-dom has no layout: the box's center on screen is where the model says
  el.getBoundingClientRect = () => {
    const b = value.value
    return { left: b.x, top: b.y, width: b.width, height: b.height, right: b.x + b.width, bottom: b.y + b.height, x: b.x, y: b.y, toJSON() {} } as DOMRect
  }
  Object.defineProperty(el, 'offsetParent', { get: () => canvas })
  Object.defineProperty(canvas, 'clientWidth', { value: 600 })
  Object.defineProperty(canvas, 'clientHeight', { value: 400 })
  return { value, active, events, el, canvas }
}
const pe = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
  new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', ...init })
async function drag(target: Element, from: [number, number], to: [number, number], init: PointerEventInit = {}) {
  target.dispatchEvent(pe('pointerdown', ...from, init))
  window.dispatchEvent(pe('pointermove', ...to, init))
  window.dispatchEvent(pe('pointerup', ...to, init))
  // Past the timer that stops swallowing the click a drag ends with
  await new Promise((r) => setTimeout(r))
}
const handle = (name: string) => document.querySelector(`[data-m3-transform-handle="${name}"]`)!
const rotator = () => document.querySelector('[data-m3-transform-rotate]')!
async function key(target: Element, k: string, init: KeyboardEventInit = {}, up = true) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
  if (up) target.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }))
  await nextTick()
}

describe('MTransformBox', () => {
  it('draws the box where its model says, with named handles while active', async () => {
    const { el, active } = setup({}, { rotation: 30 })
    expect(el.style.transform).toBe('translate(100px, 100px) rotate(30deg)')
    expect(el.style.width).toBe('200px')
    expect(document.querySelectorAll('[data-m3-transform-handle]')).toHaveLength(8)
    for (const x of document.querySelectorAll('[data-m3-transform-handle]')) expect(x.getAttribute('aria-label')).toBeTruthy()
    expect(handle('right').getAttribute('aria-valuenow')).toBe('200')
    expect(rotator().getAttribute('aria-valuenow')).toBe('30')
    active.value = false
    await nextTick()
    expect(document.querySelectorAll('[data-m3-transform-handle]')).toHaveLength(0)
  })

  it('moves by dragging, with one start and one end', async () => {
    const { value, events, el } = setup()
    await drag(el, [150, 150], [180, 140])
    expect(value.value).toMatchObject({ x: 130, y: 90, width: 200 })
    expect(events.map((e) => e[0])).toEqual(['start', 'change', 'end'])
    expect(events[2]![1]).toMatchObject({ action: 'move', source: 'pointer', cancelled: false, start: { x: 100, y: 100 }, value: { x: 130, y: 90 } })
  })

  it('leaves a click alone: no movement, no events, the content gets it', async () => {
    const { events, el } = setup()
    const click = vi.fn()
    document.querySelector('#inside')!.addEventListener('click', click)
    await drag(el, [150, 150], [151, 150])
    document.querySelector('#inside')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(events).toEqual([])
    expect(click).toHaveBeenCalledOnce()
  })

  it('works without a v-model', async () => {
    wrapper = mount(MTransformBox, { attachTo: document.body })
    const el = wrapper.element as HTMLElement
    await drag(el, [10, 10], [40, 30])
    expect(el.style.transform).toBe('translate(30px, 20px)')
    expect(el.dataset.active).toBe('')
  })

  it('resizes a turned box with the opposite corner still', async () => {
    const { value } = setup({}, { rotation: 40 })
    const before = boxCorners(value.value)[0]
    await drag(handle('bottom-right'), [300, 300], [340, 330])
    const after = boxCorners(value.value)[0]
    expect(value.value.width).toBeGreaterThan(200)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('Shift keeps the ratio and Alt resizes from the center, also pressed mid-drag', async () => {
    const { value } = setup()
    await drag(handle('bottom-right'), [300, 200], [360, 200], { shiftKey: true })
    expect(value.value).toMatchObject({ x: 100, y: 100, width: 260, height: 130 })
    handle('right').dispatchEvent(pe('pointerdown', 0, 0))
    window.dispatchEvent(pe('pointermove', 10, 0))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }))
    window.dispatchEvent(pe('pointerup', 10, 0))
    expect(value.value).toMatchObject({ x: 90, width: 280 })
  })

  it('honors aspectRatio, the limits and the grid', async () => {
    const { value } = setup({ aspectRatio: true, maxWidth: 240 })
    await drag(handle('right'), [0, 0], [500, 0])
    expect(value.value).toMatchObject({ width: 240, height: 120 })
    wrapper!.unmount()
    const g = setup({ grid: 25 })
    await drag(g.el, [150, 150], [162, 180])
    expect(g.value.value).toMatchObject({ x: 100, y: 125 })
    // Ctrl leaves the grid
    await drag(g.el, [150, 150], [157, 150], { ctrlKey: true })
    expect(g.value.value.x).toBe(107)
  })

  it('rotates from the handle and a corner zone, catching 45° steps and 15° with Shift', async () => {
    const { value } = setup()
    // Center at (200, 150): from straight up to straight right
    await drag(rotator(), [200, 50], [300, 152])
    expect(value.value.rotation).toBe(90)
    await drag(rotator(), [200, 50], [220, 50], { shiftKey: true })
    expect(value.value.rotation).toBe(105)
    await drag(document.querySelector('[data-m3-turn-zone]')!, [100, 150], [200, 50])
    expect(value.value.rotation).toBe(-165)
  })

  it('snaps to other boxes and draws the shared line', async () => {
    const { value, el } = setup({ snapTo: [{ x: 400, y: 20, width: 80, height: 40 }] })
    el.dispatchEvent(pe('pointerdown', 150, 150))
    window.dispatchEvent(pe('pointermove', 153, 67))
    await nextTick()
    // Its top (67 + ... = 17) sits on the other's top
    expect(value.value.y).toBe(20)
    expect(document.querySelectorAll('[data-m3-guide]').length).toBeGreaterThan(0)
    window.dispatchEvent(pe('pointerup', 153, 67))
    await nextTick()
    expect(document.querySelectorAll('[data-m3-guide]')).toHaveLength(0)
  })

  it('stays inside its parent', async () => {
    const { value, el } = setup({ bounds: 'parent' })
    await drag(el, [150, 150], [2000, -900])
    expect(value.value).toMatchObject({ x: 400, y: 0 })
    await drag(handle('left'), [0, 0], [-2000, 0])
    expect(value.value.x).toBeCloseTo(0, 2)
    expect(value.value.x + value.value.width).toBeCloseTo(600, 2)
  })

  it('divides drags by scale and undoes it on the handles', async () => {
    const { value, el } = setup({ scale: 2 })
    await drag(el, [150, 150], [190, 150])
    expect(value.value.x).toBe(120)
    expect((handle('top-left') as HTMLElement).style.transform).toContain('scale(0.5)')
  })

  it('Escape and pointercancel put it back', async () => {
    const { value, events, el, active } = setup()
    for (const stop of [() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })), () => window.dispatchEvent(pe('pointercancel', 0, 0))]) {
      el.dispatchEvent(pe('pointerdown', 150, 150))
      window.dispatchEvent(pe('pointermove', 250, 150))
      expect(value.value.x).toBe(200)
      stop()
      await nextTick()
      expect(value.value.x).toBe(100)
      expect(events[events.length - 1]![1].cancelled).toBe(true)
      expect(document.body.style.cursor).toBe('')
    }
    expect(active.value).toBe(true)
  })

  it('pinches and turns with a second finger, wherever it lands', async () => {
    const { value, events, el } = setup()
    const t1 = { pointerType: 'touch', pointerId: 1 }
    const t2 = { pointerType: 'touch', pointerId: 2 }
    el.dispatchEvent(pe('pointerdown', 150, 150, t1))
    document.body.dispatchEvent(pe('pointerdown', 250, 150, t2))
    window.dispatchEvent(pe('pointermove', 200, 50, t1))
    window.dispatchEvent(pe('pointermove', 200, 250, t2))
    expect(value.value).toMatchObject({ width: 400, height: 200, rotation: 90 })
    window.dispatchEvent(pe('pointerup', 200, 250, t2))
    window.dispatchEvent(pe('pointermove', 210, 50, t1))
    window.dispatchEvent(pe('pointerup', 210, 50, t1))
    expect(value.value.x).toBe(10)
    expect(events.filter((e) => e[0] !== 'change').map((e) => e[1].action)).toEqual(['pinch', 'pinch'])
  })

  it('a finger on an inactive box scrolls; a tap activates it', async () => {
    const { value, el, active } = setup()
    active.value = false
    await nextTick()
    await drag(el, [150, 150], [200, 150], { pointerType: 'touch' })
    expect(value.value.x).toBe(100)
    el.click()
    expect(active.value).toBe(true)
  })

  it('pressing elsewhere in the parent leaves it, outside the parent does not', async () => {
    const { active } = setup()
    document.body.dispatchEvent(pe('pointerdown', 0, 0))
    expect(active.value).toBe(true)
    document.querySelector('#elsewhere')!.dispatchEvent(pe('pointerdown', 0, 0))
    expect(active.value).toBe(false)
  })

  it('does everything from the keyboard, one gesture per held key', async () => {
    const { value, events, el, active } = setup({ flippable: true })
    await key(el, 'ArrowRight', {}, false)
    await key(el, 'ArrowRight', { repeat: true }, false)
    await key(el, 'ArrowRight', { repeat: true })
    expect(value.value.x).toBe(103)
    expect(events.filter((e) => e[0] !== 'change')).toHaveLength(2)
    expect(events[events.length - 1]![1]).toMatchObject({ source: 'keyboard', start: { x: 100 } })
    await key(el, 'ArrowUp', { shiftKey: true })
    expect(value.value.y).toBe(90)
    await key(el, 'ArrowRight', { ctrlKey: true, shiftKey: true })
    expect(value.value).toMatchObject({ x: 103, width: 210 })
    await key(el, ']')
    await key(el, '}', { shiftKey: true })
    expect(value.value.rotation).toBe(16)
    await key(rotator(), 'Home')
    expect(value.value.rotation).toBe(0)
    await key(rotator(), 'ArrowUp')
    expect(value.value.rotation).toBe(1)
    await key(rotator(), 'Home')
    await key(handle('left'), 'ArrowLeft')
    expect(value.value).toMatchObject({ x: 102, width: 211 })
    await key(handle('left'), 'ArrowUp')
    expect(value.value).toMatchObject({ x: 102, width: 211 })
    await key(el, 'h')
    expect(value.value.flipX).toBe(true)
    await key(handle('left'), 'Escape')
    expect(document.activeElement).toBe(el)
    expect(active.value).toBe(true)
    await key(el, 'Escape')
    expect(active.value).toBe(false)
    await key(el, 'ArrowRight')
    expect(value.value.x).toBe(102)
    await key(el, 'Enter')
    expect(active.value).toBe(true)
  })

  it('emits delete, and only what is allowed', async () => {
    const onDelete = vi.fn()
    const { value, el } = setup({ onDelete, resizable: false, rotatable: false, movable: false })
    expect(document.querySelectorAll('.m3-transform-handle')).toHaveLength(0)
    await key(el, 'ArrowRight')
    await key(el, ']')
    await key(el, 'ArrowRight', { ctrlKey: true })
    await drag(el, [150, 150], [200, 150])
    expect(value.value).toMatchObject({ x: 100, width: 200, rotation: 0 })
    await key(el, 'Delete')
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('disabled just shows the content', async () => {
    const { value, el } = setup({ disabled: true })
    expect(el.hasAttribute('tabindex')).toBe(false)
    expect(document.querySelectorAll('.m3-transform-handle')).toHaveLength(0)
    await drag(el, [150, 150], [200, 150])
    expect(value.value.x).toBe(100)
  })

  it('shows the badge during a gesture and the toolbar outside one', async () => {
    const { el } = setup({}, {}, { toolbar: () => h('button', { id: 'tool' }, 'Delete') })
    expect(document.querySelector('#tool')).toBeTruthy()
    el.dispatchEvent(pe('pointerdown', 150, 150))
    window.dispatchEvent(pe('pointermove', 160, 150))
    await nextTick()
    expect(document.querySelector('#tool')).toBeNull()
    expect(el.textContent).toContain('110, 100')
    window.dispatchEvent(pe('pointerup', 160, 150))
  })

  it('hides side handles on a box too small for them', () => {
    setup({}, { width: 30, height: 200 })
    expect([...document.querySelectorAll('[data-m3-transform-handle]')].map((x) => x.getAttribute('data-m3-transform-handle')))
      .toEqual(['right', 'left', 'top-left', 'top-right', 'bottom-right', 'bottom-left'])
  })

  it('exposes flip, rotateTo and getBounds', async () => {
    const { value, events } = setup()
    const api = wrapper!.findComponent(MTransformBox).vm as unknown as { flip(a: 'x' | 'y'): void; rotateTo(d: number): void; getBounds(): unknown }
    api.flip('y')
    api.rotateTo(450)
    expect(value.value).toMatchObject({ flipY: true, rotation: 90 })
    expect(api.getBounds()).toEqual({ x: 150, y: 50, width: 100, height: 200 })
    expect(events[0]![1]).toMatchObject({ action: 'flip', source: 'program' })
  })
})
