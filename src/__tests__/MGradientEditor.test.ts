import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MGradientEditor from '../components/MGradientEditor.vue'
import MColorPicker from '../components/MColorPicker.vue'
import type { Gradient } from '../composables/gradients'

// happy-dom has no layout: the bar is 440 × 40 at (0, 200) (its stops travel 400px from x = 20) and the preview 400 × 160
// at the origin
const rects: [string, DOMRect][] = [
  ['data-gradient-bar', new DOMRect(0, 200, 440, 40)],
  ['data-gradient-preview', new DOMRect(0, 0, 400, 160)],
]
const at = (position: number) => ({ clientX: 20 + position * 4, clientY: 220 })
const original = HTMLElement.prototype.getBoundingClientRect

const wrappers: VueWrapper[] = []
beforeEach(() => {
  HTMLElement.prototype.getBoundingClientRect = function () {
    return rects.find(([name]) => this.hasAttribute(name))?.[1] ?? original.call(this)
  }
})
afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount())
  HTMLElement.prototype.getBoundingClientRect = original
  vi.useRealTimers()
})

const two = (): Gradient => ({ type: 'linear', angle: 90, stops: [{ color: '#000000', position: 0 }, { color: '#ffffff', position: 100 }] })
const three = (): Gradient => ({
  type: 'linear', angle: 90,
  stops: [{ color: '#ff0000', position: 0 }, { color: '#00ff00', position: 50 }, { color: '#0000ff', position: 100 }],
})

async function setup(initial: Gradient | undefined, props: Record<string, unknown> = {}, slots = {}) {
  const model = ref(initial)
  const changes: Gradient[] = []
  const selects: number[] = []
  const Host = defineComponent(() => () => h(MGradientEditor, {
    modelValue: model.value, ...props,
    'onUpdate:modelValue': (v: Gradient) => { model.value = v },
    onChange: (v: Gradient) => { changes.push(v) },
    onSelect: (i: number) => { selects.push(i) },
  }, slots))
  const w = mount(Host, { attachTo: document.body })
  wrappers.push(w)
  await nextTick()
  return {
    w, model, changes, selects,
    editor: w.findComponent(MGradientEditor),
    bar: w.get('[data-gradient-bar]'),
    stops: () => w.findAll('[data-gradient-stop]'),
    positions: () => model.value!.stops.map((s) => s.position),
    button: (label: string) => w.get(`button[aria-label="${label}"]`),
  }
}
const pointer = (type: string, init: PointerEventInit = {}) =>
  new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', ...init })
const down = (el: { element: Element }, init: PointerEventInit) => el.element.dispatchEvent(pointer('pointerdown', init))
const move = (init: PointerEventInit) => window.dispatchEvent(pointer('pointermove', init))
const up = () => window.dispatchEvent(pointer('pointerup'))

describe('MGradientEditor stops', () => {
  it('names each stop with its color and position', async () => {
    const { stops, w } = await setup(three())
    expect(w.get('[role=group]').attributes('aria-label')).toBe('Gradient editor')
    const a = stops()[1]!.attributes()
    expect([a.role, a['aria-label'], a['aria-valuenow'], a['aria-valuetext']]).toEqual(['slider', 'Color stop 2', '50', '#00ff00 at 50%'])
  })

  it('adds one where the bar is pressed, in the color there, and drags it on', async () => {
    const { bar, model, changes, positions, stops } = await setup(two())
    down(bar, at(50))
    expect(model.value!.stops[1]).toEqual({ color: '#808080', position: 50 })
    move(at(60))
    expect(positions()).toEqual([0, 60, 100])
    expect(changes).toHaveLength(0)
    up()
    expect(changes).toHaveLength(1)
    await nextTick()
    await nextTick()
    expect(document.activeElement!.getAttribute('aria-valuenow')).toBe('60')
    expect(stops()).toHaveLength(3)
  })

  it('drags one past another, keeping its element and its focus', async () => {
    const { bar, model, positions } = await setup(three())
    down(bar, at(50))
    await nextTick()
    const el = document.activeElement
    move(at(20))
    move({ clientX: -500, clientY: 220 })
    expect(positions()).toEqual([0, 0, 100])
    move(at(99.6))
    await nextTick()
    expect(positions()).toEqual([0, 100, 100])
    up()
    down(bar, at(0))
    move(at(100))
    move(at(70))
    up()
    expect(model.value!.stops.map((s) => s.color)).toEqual(['#ff0000', '#00ff00', '#0000ff'])
    expect(el!.isConnected).toBe(true)
  })

  it('reorders when dragged across', async () => {
    const { bar, model, stops } = await setup(three())
    down(bar, at(0))
    await nextTick()
    const el = document.activeElement
    move(at(70))
    up()
    await nextTick()
    expect(model.value!.stops.map((s) => s.color)).toEqual(['#00ff00', '#ff0000', '#0000ff'])
    expect(document.activeElement).toBe(el)
    expect(el!.getAttribute('aria-label')).toBe('Color stop 2')
    // Back in order in the DOM once the focus is gone
    ;(el as HTMLElement).blur()
    await nextTick()
    expect(stops().map((s) => s.attributes('aria-valuenow'))).toEqual(['50', '70', '100'])
  })

  it('removes one dragged away, and takes it back if it returns', async () => {
    const { bar, positions, changes } = await setup(three())
    down(bar, at(50))
    move({ ...at(50), clientY: 320 })
    expect(positions()).toEqual([0, 100])
    move(at(40))
    expect(positions()).toEqual([0, 40, 100])
    move({ ...at(40), clientY: 100 })
    up()
    expect(positions()).toEqual([0, 100])
    expect(changes).toHaveLength(1)
    // Two are the least
    down(bar, at(0))
    move({ ...at(0), clientY: 400 })
    up()
    expect(positions()).toEqual([0, 100])
  })

  it('puts it all back on Escape, even without a v-model bound', async () => {
    const start = three()
    const { bar, model, changes } = await setup(start)
    down(bar, at(50))
    move({ ...at(50), clientY: 320 })
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(model.value).toEqual(start)
    expect(changes).toHaveLength(0)

    const w = mount(MGradientEditor, { props: { modelValue: start }, attachTo: document.body })
    wrappers.push(w)
    down(w.get('[data-gradient-bar]'), at(50))
    move(at(80))
    window.dispatchEvent(pointer('pointercancel'))
    const updates = w.emitted('update:modelValue') as [Gradient][]
    expect(updates.map(([g]) => g.stops[1]!.position)).toEqual([80, 50])
  })

  it('adds on a tap, not while a finger scrolls', async () => {
    const { bar, positions } = await setup(two())
    down(bar, { ...at(50), pointerType: 'touch' })
    move({ ...at(50), clientY: 100, pointerType: 'touch' })
    expect(positions()).toEqual([0, 100])
    bar.element.dispatchEvent(new MouseEvent('click', { bubbles: true, ...at(50) }))
    expect(positions()).toEqual([0, 50, 100])
  })

  it('moves, removes and opens the color from the keyboard', async () => {
    const { stops, positions, changes, w } = await setup(three())
    ;(stops()[1]!.element as HTMLElement).focus()
    await stops()[1]!.trigger('keydown', { key: 'ArrowRight' })
    await stops()[1]!.trigger('keydown', { key: 'ArrowLeft', shiftKey: true })
    expect(positions()).toEqual([0, 41, 100])
    await stops()[1]!.trigger('keydown', { key: 'Home' })
    expect(positions()).toEqual([0, 0, 100])
    expect(changes).toHaveLength(3)
    await stops()[1]!.trigger('keydown', { key: 'Enter' })
    expect(w.findComponent(MColorPicker).find('button').attributes('aria-expanded')).toBe('true')
    await stops()[1]!.trigger('keydown', { key: 'Delete' })
    expect(positions()).toEqual([0, 100])
    await nextTick()
    expect(document.activeElement!.getAttribute('aria-label')).toBe('Color stop 2')
    await stops()[1]!.trigger('keydown', { key: 'Backspace' })
    expect(positions()).toEqual([0, 100])
  })

  it('adds in the widest gap with its button, up to max-stops', async () => {
    const { button, positions } = await setup(three(), { maxStops: 4 })
    await button('Add color stop').trigger('click')
    expect(positions()).toEqual([0, 25, 50, 100])
    expect(button('Add color stop').attributes('disabled')).toBeDefined()
    await button('Remove color stop').trigger('click')
    expect(positions()).toEqual([0, 50, 100])
  })

  it('reverses and spaces evenly', async () => {
    const { button, model, positions } = await setup({ ...three(), stops: [{ color: '#ff0000', position: 10 }, { color: '#00ff00', position: 20 }, { color: '#0000ff', position: 100 }] })
    await button('Reverse').trigger('click')
    expect(model.value!.stops.map((s) => `${s.color} ${s.position}`)).toEqual(['#0000ff 0', '#00ff00 80', '#ff0000 90'])
    await button('Distribute evenly').trigger('click')
    expect(positions()).toEqual([0, 50, 100])
  })
})

describe('MGradientEditor values', () => {
  it('recolors the selected stop live and commits once it rests', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { w, stops, model, changes } = await setup(three())
    await stops()[2]!.trigger('focus')
    const picker = w.findComponent(MColorPicker)
    expect(picker.props('modelValue')).toBe('#0000ff')
    picker.vm.$emit('update:modelValue', '#0000fe')
    picker.vm.$emit('update:modelValue', '#0000fd80')
    expect(model.value!.stops[2]!.color).toBe('#0000fd80')
    expect(changes).toHaveLength(0)
    vi.advanceTimersByTime(500)
    expect(changes).toHaveLength(1)
  })

  it('switches type and edits the angle and the center', async () => {
    const { w, model } = await setup(two())
    const angle = w.get('[data-gradient-angle]')
    expect(angle.attributes('aria-valuenow')).toBe('90')
    await angle.trigger('keydown', { key: 'ArrowLeft', shiftKey: true })
    expect(model.value!.angle).toBe(75)
    await w.findAll('button').find((b) => b.text().includes('Radial'))!.trigger('click')
    expect(model.value!.type).toBe('radial')
    expect(w.find('[data-gradient-angle]').exists()).toBe(false)
    await w.get('[data-gradient-center]').trigger('keydown', { key: 'ArrowUp', shiftKey: true })
    expect(model.value!.center).toEqual({ x: 50, y: 40 })
    await w.findAll('button').find((b) => b.text().includes('Circle'))!.trigger('click')
    expect(model.value!.shape).toBe('circle')
  })

  it('drags the angle around the middle, by 15° with Shift, and the center', async () => {
    const { w, model, changes } = await setup({ ...two(), type: 'conic' })
    down(w.get('[data-gradient-angle]'), { clientX: 260, clientY: 80 })
    move({ clientX: 200, clientY: 150 })
    expect(model.value!.angle).toBe(180)
    move({ clientX: 100, clientY: 82, shiftKey: true })
    expect(model.value!.angle).toBe(270)
    up()
    down(w.get('[data-gradient-center]'), { clientX: 200, clientY: 80 })
    move({ clientX: 100, clientY: 900 })
    up()
    expect(model.value!.center).toEqual({ x: 25, y: 100 })
    expect(changes).toHaveLength(2)
  })

  it('shows CSS and reads it back', async () => {
    const { w, model } = await setup(two())
    const css = w.findAll('input').find((i) => i.element.value.startsWith('linear-gradient'))!
    expect(css.element.value).toBe('linear-gradient(90deg, #000000 0%, #ffffff 100%)')
    await css.trigger('focus')
    await css.setValue('radial-gradient(circle at top left, red, blue 40%)')
    expect(model.value).toEqual({
      type: 'radial', shape: 'circle', center: { x: 0, y: 0 }, stops: [{ color: '#ff0000', position: 0 }, { color: '#0000ff', position: 40 }],
    })
    await css.setValue('nope')
    await css.trigger('blur')
    expect(w.text()).toContain('Not a CSS gradient')
    expect(model.value!.type).toBe('radial')
  })

  it('applies presets, given as data or CSS, and only of the types allowed', async () => {
    const presets = [{ label: 'Fire', value: 'linear-gradient(0deg, red, yellow)' }, { value: { ...two(), type: 'conic' } }, { label: 'Broken', value: 'nope' }]
    const { button, model, w } = await setup(two(), { presets, types: ['linear'] })
    expect(w.findAll('.m3-gradient-preset')).toHaveLength(1)
    await button('Fire').trigger('click')
    expect(model.value!.stops[1]!.color).toBe('#ffff00')
    expect(button('Fire').attributes('aria-pressed')).toBe('true')
    expect(w.text()).not.toContain('Radial')
  })

  it('follows a value set from outside without emitting it back', async () => {
    const { model, stops, changes, editor } = await setup(two())
    model.value = { ...three(), stops: [...three().stops, { color: '#123456', position: 10 }] }
    await nextTick()
    expect(stops().map((s) => s.attributes('aria-valuenow'))).toEqual(['0', '10', '50', '100'])
    expect(editor.emitted('update:modelValue')).toBeUndefined()
    expect(changes).toHaveLength(0)
  })

  it('never changes the object it was given, nor hands out its own', async () => {
    const start = three()
    const { stops, model } = await setup(start)
    await stops()[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(start).toEqual(three())
    const out = model.value!
    out.stops[0]!.color = 'broken'
    expect(stops()[0]!.attributes('aria-valuetext')).toBe('#ff0000 at 1%')
  })

  it('does nothing while readonly or disabled', async () => {
    for (const lock of ['readonly', 'disabled']) {
      const { bar, stops, model, button } = await setup(three(), { [lock]: true })
      down(bar, at(50))
      move(at(70))
      up()
      await stops()[1]!.trigger('keydown', { key: 'Delete' })
      expect(model.value).toEqual(three())
      expect(button('Reverse').attributes('disabled')).toBeDefined()
    }
  })

  it('copes with no value, no stops and one stop', async () => {
    expect((await setup(undefined)).stops()).toHaveLength(2)
    expect((await setup({ type: 'linear', stops: [] })).stops()).toHaveLength(2)
    const one = await setup({ type: 'linear', stops: [{ color: '#ff0000', position: 30 }] })
    expect(one.stops()).toHaveLength(1)
    await one.button('Add color stop').trigger('click')
    expect(one.positions()).toEqual([30, 100])
  })

  it('exposes its edits and fills its slots', async () => {
    const { editor, model, w } = await setup(two(), {}, { preview: (s: { css: string }) => `css:${s.css}` })
    const vm = editor.vm as unknown as { addStop(p?: number, c?: string): number | null; removeStop(i: number): boolean; toCss(): string }
    expect(vm.addStop(30, '#abcdef')).toBe(1)
    expect(model.value!.stops[1]).toEqual({ color: '#abcdef', position: 30 })
    expect(vm.toCss()).toContain('#abcdef 30%')
    expect(vm.removeStop(1)).toBe(true)
    expect(vm.removeStop(0)).toBe(false)
    expect(w.text()).toContain('css:linear-gradient(')
  })
})
