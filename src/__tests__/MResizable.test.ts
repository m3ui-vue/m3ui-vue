import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MResizable from '../components/MResizable.vue'

// What the shared live region says once it has settled
const announced = async (politeness = 'assertive') => {
  await new Promise((r) => setTimeout(r, 120))
  return (document.querySelector(`[data-m3-announcer="${politeness}"]`)?.textContent ?? '').replace(/\u00a0$/, '')
}


let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const pe = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
  new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, ...init })

async function drag(handle: Element, dx: number, dy: number, init: PointerEventInit = {}) {
  handle.dispatchEvent(pe('pointerdown', 100, 100, init))
  window.dispatchEvent(pe('pointermove', 100 + dx, 100 + dy, init))
  window.dispatchEvent(pe('pointerup', 100 + dx, 100 + dy, init))
  await nextTick()
}

/** A parent holding the v-model, so the size makes the round trip */
function withModel(props: Record<string, unknown> = {}, initial = { width: 200, height: 100 }) {
  const size = ref({ ...initial })
  const renders = ref(0)
  const Parent = defineComponent({
    setup: () => () => {
      renders.value // re-render on demand
      return h(MResizable, {
        ...props,
        modelValue: size.value,
        'onUpdate:modelValue': (v: { width: number; height: number }) => (size.value = v),
      }, () => h('p', 'content'))
    },
  })
  wrapper = mount(Parent, { attachTo: document.body })
  return { size, renders }
}

const root = () => wrapper!.find('.m3-resizable').element as HTMLElement
const handle = (name: string) => wrapper!.find(`[data-m3-resize-handle="${name}"]`).element

describe('MResizable', () => {
  it('renders its content at the v-model size with the default handles', () => {
    withModel()
    expect(root().style.width).toBe('200px')
    expect(root().style.height).toBe('100px')
    expect(wrapper!.text()).toContain('content')
    const names = wrapper!.findAll('[data-m3-resize-handle]').map((w) => w.attributes('data-m3-resize-handle'))
    expect(names).toEqual(['end', 'bottom', 'bottom-end'])
  })

  it('resizes with a pointer drag and keeps the size through the v-model round trip and later re-renders', async () => {
    const { size, renders } = withModel()
    await drag(handle('bottom-end'), 60, 30)
    expect(size.value).toEqual({ width: 260, height: 130 })
    expect(root().style.width).toBe('260px')
    renders.value++
    await nextTick()
    expect(root().style.width).toBe('260px')
    expect(root().style.height).toBe('130px')
  })

  it('writes every move while dragging, and the parent re-rendering mid-drag does not put an older size back', async () => {
    const { renders } = withModel()
    const el = handle('end')
    el.dispatchEvent(pe('pointerdown', 100, 100))
    window.dispatchEvent(pe('pointermove', 140, 100))
    await nextTick()
    expect(root().style.width).toBe('240px')
    renders.value++
    await nextTick()
    expect(root().style.width).toBe('240px')
    window.dispatchEvent(pe('pointermove', 150, 100))
    await nextTick()
    expect(root().style.width).toBe('250px')
    window.dispatchEvent(pe('pointerup', 150, 100))
  })

  it('emits resize-start, resize and resize-end, and update:width / update:height', async () => {
    wrapper = mount(MResizable, { props: { width: 200, height: 100 }, attachTo: document.body })
    await drag(handle('end'), 50, 0)
    expect(wrapper.emitted('resize-start')![0][0]).toMatchObject({ width: 200, height: 100, handle: 'end', source: 'pointer' })
    expect(wrapper.emitted('resize')!.at(-1)![0]).toMatchObject({ width: 250, height: 100 })
    expect(wrapper.emitted('resize-end')![0][0]).toMatchObject({ width: 250, cancelled: false })
    expect(wrapper.emitted('update:width')![0]).toEqual([250])
    // One-way props: the box keeps the size it was resized to
    expect(root().style.width).toBe('250px')
  })

  it('keeps within min and max and snaps to the step', async () => {
    const { size } = withModel({ minWidth: 150, maxWidth: 300, step: 20 })
    await drag(handle('end'), 500, 0)
    expect(size.value.width).toBe(300)
    await drag(handle('end'), -500, 0)
    expect(size.value.width).toBe(150)
    await drag(handle('bottom'), 0, 27)
    expect(size.value.height).toBe(120)
  })

  it('keeps the aspect ratio', async () => {
    const { size } = withModel({ aspectRatio: true })
    await drag(handle('end'), 100, 0)
    expect(size.value).toEqual({ width: 300, height: 150 })
  })

  it('locks the ratio while Shift is held', async () => {
    const { size } = withModel()
    await drag(handle('bottom-end'), 100, 0, { shiftKey: true })
    expect(size.value).toEqual({ width: 300, height: 150 })
  })

  it('cancels with Escape', async () => {
    const { size } = withModel()
    handle('end').dispatchEvent(pe('pointerdown', 100, 100))
    window.dispatchEvent(pe('pointermove', 180, 100))
    expect(size.value.width).toBe(280)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(size.value.width).toBe(200)
    expect(root().style.width).toBe('200px')
  })

  it('moves the box with v-model:x / v-model:y when a start or top handle is dragged', async () => {
    const pos = ref({ x: 50, y: 40 })
    const size = ref({ width: 200, height: 100 })
    wrapper = mount(defineComponent({
      setup: () => () => h(MResizable, {
        handles: ['top-start'],
        x: pos.value.x,
        y: pos.value.y,
        modelValue: size.value,
        'onUpdate:x': (v: number) => (pos.value.x = v),
        'onUpdate:y': (v: number) => (pos.value.y = v),
        'onUpdate:modelValue': (v: { width: number; height: number }) => (size.value = v),
      }),
    }), { attachTo: document.body })
    await drag(handle('top-start'), -20, -10)
    expect(size.value).toEqual({ width: 220, height: 110 })
    expect(pos.value).toEqual({ x: 30, y: 30 })
    expect(root().style.left).toBe('30px')
    expect(root().style.top).toBe('30px')
  })

  it('puts the end handle on the left right to left: dragging it left grows the box', async () => {
    const holder = document.createElement('div')
    holder.setAttribute('dir', 'rtl')
    document.body.appendChild(holder)
    wrapper = mount(MResizable, { props: { width: 200, height: 100 }, attachTo: holder })
    await drag(handle('end'), -40, 0)
    expect(wrapper.emitted('update:width')![0]).toEqual([240])
  })

  it('resizes from the keyboard on a focused handle', async () => {
    const { size } = withModel({ maxWidth: 400 })
    const end = wrapper!.find('[data-m3-resize-handle="end"]')
    await end.trigger('keydown', { key: 'ArrowRight' })
    expect(size.value.width).toBe(210)
    await end.trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    expect(size.value.width).toBe(260)
    await end.trigger('keydown', { key: 'ArrowUp' })
    expect(size.value.height).toBe(100)
    await end.trigger('keydown', { key: 'End' })
    expect(size.value.width).toBe(400)
    await end.trigger('keydown', { key: 'Home' })
    expect(size.value.width).toBe(48)
    await wrapper!.find('[data-m3-resize-handle="bottom-end"]').trigger('keydown', { key: 'ArrowDown' })
    expect(size.value).toEqual({ width: 48, height: 110 })
  })

  it('exposes edges as window splitters and corners as named buttons that announce the size', async () => {
    withModel({ minWidth: 100, maxWidth: 400 })
    const end = wrapper!.find('[data-m3-resize-handle="end"]')
    expect(end.attributes()).toMatchObject({
      role: 'separator',
      'aria-orientation': 'vertical',
      'aria-valuenow': '200',
      'aria-valuemin': '100',
      'aria-valuemax': '400',
      'aria-label': 'Resize width',
      tabindex: '0',
    })
    const bottom = wrapper!.find('[data-m3-resize-handle="bottom"]')
    expect(bottom.attributes('aria-orientation')).toBe('horizontal')
    expect(bottom.attributes('aria-valuemax')).toBeUndefined()
    const corner = wrapper!.find('[data-m3-resize-handle="bottom-end"]')
    expect(corner.attributes('role')).toBe('button')
    await corner.trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    expect(await announced('polite')).toBe('210 by 100 pixels')
    expect(end.attributes('aria-valuenow')).toBe('210')
  })

  it('has no handles when disabled, and takes a custom handle slot', async () => {
    wrapper = mount(MResizable, {
      props: { width: 100, height: 100, disabled: true },
      slots: { handle: '<i class="my-grip">{{ params.handle }}</i>' },
    })
    expect(wrapper.find('[data-m3-resize-handle]').exists()).toBe(false)
    await wrapper.setProps({ disabled: false, handles: ['top', 'start'] })
    expect(wrapper.findAll('.my-grip').map((w) => w.text())).toEqual(['top', 'start'])
  })
})
