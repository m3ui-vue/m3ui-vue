import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MCurveEditor from '../components/MCurveEditor.vue'
import type { BezierPoints, CurvePoint } from '../composables/curves'

// happy-dom has no layout: a plot of 428 × 240 at the window's origin. Without axes the drawing area is 400 × 212 from
// (14, 14)
const SIZE = { width: 428, height: 240 }
const PAD = 14
const at = (x: number, y: number) => ({ clientX: PAD + x * 400, clientY: PAD + (1 - y) * 212 })

const wrappers: VueWrapper[] = []
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => SIZE.width })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => SIZE.height })
})
afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount())
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
  vi.useRealTimers()
})

/** Mounts it bound to a ref, as v-model would */
async function setup(initial: unknown, props: Record<string, unknown> = {}, slots = {}) {
  const model = ref(initial)
  const changes: unknown[] = []
  const selects: unknown[] = []
  const Host = defineComponent(() => () =>
    h(MCurveEditor as never, {
      modelValue: model.value, axes: false, overshoot: 0, ...props,
      'onUpdate:modelValue': (v: unknown) => { model.value = v },
      onChange: (v: unknown) => changes.push(v),
      onSelect: (i: unknown) => selects.push(i),
    }, slots))
  const w = mount(Host, { attachTo: document.body })
  wrappers.push(w)
  await nextTick()
  return {
    w, model, changes, selects,
    editor: w.findComponent(MCurveEditor as never) as VueWrapper,
    plot: w.get('[data-curve-plot]'),
    handles: () => w.findAll('.m3-curve-handle'),
  }
}
const pointer = (type: string, init: PointerEventInit = {}) =>
  new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', ...init })
const down = (el: { element: Element }, init: PointerEventInit) => el.element.dispatchEvent(pointer('pointerdown', init))
const move = (init: PointerEventInit) => window.dispatchEvent(pointer('pointermove', init))
const up = (init: PointerEventInit = {}) => window.dispatchEvent(pointer('pointerup', init))

describe('MCurveEditor bezier', () => {
  it('names its handles and says where they are', async () => {
    const { handles, w } = await setup([0.2, 0, 0, 1])
    expect(w.get('[role=group]').attributes('aria-label')).toBe('Curve editor')
    expect(handles()).toHaveLength(2)
    const a = handles()[0]!.attributes()
    expect(a.role).toBe('slider')
    expect(a['aria-label']).toBe('Handle 1')
    expect(a['aria-valuenow']).toBe('0.2')
    expect(a['aria-valuetext']).toBe('x 0.2, y 0')
  })

  it('drags the handle under the pointer, live, and commits once', async () => {
    const { plot, model, changes } = await setup([0.2, 0.2, 0.8, 0.8])
    down(plot, at(0.2, 0.2))
    move(at(0.5, 0.4))
    expect(model.value).toEqual([0.5, 0.4, 0.8, 0.8])
    move(at(0.6, 0.1))
    expect(changes).toHaveLength(0)
    up()
    expect(model.value).toEqual([0.6, 0.1, 0.8, 0.8])
    expect(changes).toEqual([[0.6, 0.1, 0.8, 0.8]])
    move(at(0, 0))
    expect(model.value).toEqual([0.6, 0.1, 0.8, 0.8])
  })

  it('keeps x inside 0–1 and lets y overshoot as far as the plot shows', async () => {
    const { plot, handles, model } = await setup([0.5, 0.5, 0.8, 0.8], { overshoot: 0.5 })
    down(plot, { clientX: parseFloat((handles()[0]!.element as HTMLElement).style.left), clientY: parseFloat((handles()[0]!.element as HTMLElement).style.top) })
    move({ clientX: 5000, clientY: -5000 })
    up()
    expect(model.value).toEqual([1, 1.5, 0.8, 0.8])
  })

  it('puts it all back on Escape and on pointercancel', async () => {
    const start = [0.2, 0.2, 0.8, 0.8]
    const { plot, model, changes } = await setup(start)
    down(plot, at(0.2, 0.2))
    await nextTick()
    move(at(0.5, 0.5))
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(model.value).toEqual(start)
    down(plot, at(0.2, 0.2))
    move(at(0.5, 0.5))
    window.dispatchEvent(pointer('pointercancel'))
    expect(model.value).toEqual(start)
    expect(changes).toHaveLength(0)
  })

  it('moves with the keyboard, ten times as far with Shift', async () => {
    const { handles, model, changes } = await setup([0.2, 0.2, 0.8, 0.8])
    await handles()[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(model.value).toEqual([0.21, 0.2, 0.8, 0.8])
    await handles()[0]!.trigger('keydown', { key: 'ArrowUp', shiftKey: true })
    expect(model.value).toEqual([0.21, 0.3, 0.8, 0.8])
    await handles()[1]!.trigger('keydown', { key: 'Home' })
    expect(model.value).toEqual([0.21, 0.3, 0, 0.8])
    expect(changes).toHaveLength(3)
    await handles()[1]!.trigger('keydown', { key: 'Delete' })
    expect(handles()).toHaveLength(2)
  })

  it('snaps, unless Alt is held', async () => {
    const { plot, handles, model } = await setup([0.2, 0.2, 0.8, 0.8], { snap: 0.25 })
    down(plot, at(0.2, 0.2))
    move(at(0.45, 0.3))
    expect(model.value).toEqual([0.5, 0.25, 0.8, 0.8])
    move({ ...at(0.45, 0.3), altKey: true })
    expect(model.value).toEqual([0.45, 0.3, 0.8, 0.8])
    up()
    await handles()[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect((model.value as number[])[0]).toBe(0.75)
  })

  it('reads CSS typed into its field and shows the value as CSS', async () => {
    const { w, model } = await setup([0.2, 0, 0, 1])
    const css = w.findAll('input').find((i) => i.element.value.startsWith('cubic-bezier'))!
    expect(css.element.value).toBe('cubic-bezier(0.2, 0, 0, 1)')
    await css.trigger('focus')
    await css.setValue('ease-in')
    expect(model.value).toEqual([0.42, 0, 1, 1])
    expect(css.element.value).toBe('ease-in')
    await css.trigger('blur')
    expect(css.element.value).toBe('cubic-bezier(0.42, 0, 1, 1)')
    await css.trigger('focus')
    await css.setValue('cubic-bezier(3')
    await css.trigger('blur')
    expect(model.value).toEqual([0.42, 0, 1, 1])
    expect(w.text()).toContain('Not a cubic-bezier()')
  })

  it('takes exact values, past the plot too', async () => {
    const { w, model, handles } = await setup([0.2, 0, 0, 1])
    const y2 = w.findAll('input')[3]!
    await y2.setValue('2.35')
    expect(model.value).toEqual([0.2, 0, 0, 2.35])
    // The plot grew to show it
    expect(parseFloat((handles()[1]!.element as HTMLElement).style.top)).toBeGreaterThanOrEqual(PAD)
  })

  it('applies presets without handing them out, and marks the current one', async () => {
    const mine: BezierPoints = [0.1, 0.2, 0.3, 0.4]
    const { w, model, changes } = await setup([0.2, 0, 0, 1], { presets: [{ label: 'Mine', value: mine }] })
    const button = w.findAll('button').find((b) => b.text() === 'Mine')!
    expect(button.attributes('aria-pressed')).toBe('false')
    await button.trigger('click')
    expect(model.value).toEqual(mine)
    expect(model.value).not.toBe(mine)
    expect(changes).toHaveLength(1)
    expect(button.attributes('aria-pressed')).toBe('true')
    const none = await setup([0.2, 0, 0, 1], { presets: false })
    expect(none.w.find('[aria-pressed]').exists()).toBe(false)
  })

  it('does nothing while readonly or disabled', async () => {
    for (const lock of ['readonly', 'disabled']) {
      const start = [0.2, 0.2, 0.8, 0.8]
      const { plot, handles, model } = await setup(start, { [lock]: true })
      down(plot, at(0.2, 0.2))
      move(at(0.5, 0.5))
      up()
      await handles()[0]!.trigger('keydown', { key: 'ArrowRight' })
      expect(model.value).toEqual(start)
      expect(handles()[0]!.attributes(`aria-${lock}`)).toBe('true')
      expect(handles()[0]!.attributes('tabindex')).toBe(lock === 'disabled' ? '-1' : '0')
    }
  })

  it('works without a v-model, and survives a broken value', async () => {
    const w = mount(MCurveEditor, { attachTo: document.body })
    wrappers.push(w)
    await w.findAll('.m3-curve-handle')[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.findAll('.m3-curve-handle')[0]!.attributes('aria-valuenow')).toBe('0.21')
    const broken = await setup([1, NaN, 'x'])
    expect(broken.handles()).toHaveLength(2)
  })
})

describe('MCurveEditor spring', () => {
  it('draws the spring, says what it does and gives it as linear()', async () => {
    const { w, handles, editor } = await setup({ dampingRatio: 0.6, stiffness: 800 }, { mode: 'spring' })
    expect(handles()).toHaveLength(0)
    expect(w.get('[data-curve-path]').attributes('d')!.length).toBeGreaterThan(200)
    expect(w.text()).toMatch(/Settles in \d+ ms, \d(\.\d)?% overshoot/)
    expect((editor.vm as unknown as { toCss(): string }).toCss()).toMatch(/^linear\(0, .+, 1\)$/)
  })

  it('takes a typed stiffness and the scheme presets', async () => {
    const { w, model, changes } = await setup({ dampingRatio: 0.9, stiffness: 700 }, { mode: 'spring' })
    const k = w.findAll('input').find((i) => i.element.value === '700')!
    expect(k.attributes('aria-label')).toBe('Stiffness')
    await k.setValue('1200')
    expect(model.value).toEqual({ dampingRatio: 0.9, stiffness: 1200 })
    await w.findAll('button').find((b) => b.text() === 'Expressive fast')!.trigger('click')
    expect(model.value).toEqual({ dampingRatio: 0.6, stiffness: 800 })
    expect(changes).toHaveLength(2)
  })

  it('switches mode with its value, in either order', async () => {
    const w = mount(MCurveEditor as never, { props: { mode: 'spring', modelValue: { dampingRatio: 1, stiffness: 300 } } as never, attachTo: document.body })
    wrappers.push(w)
    await w.setProps({ mode: 'points', modelValue: [{ x: 0, y: 1 }, { x: 1, y: 0 }] } as never)
    expect(w.findAll('.m3-curve-handle')).toHaveLength(2)
    await w.setProps({ modelValue: [0, 0, 1, 1], mode: 'bezier' } as never)
    expect(w.findAll('.m3-curve-handle')[1]!.attributes('aria-valuenow')).toBe('1')
    await w.setProps({ mode: 'spring' } as never)
    expect(w.findAll('.m3-curve-handle')).toHaveLength(0)
  })
})

describe('MCurveEditor points', () => {
  const line = (): CurvePoint[] => [{ x: 0, y: 0 }, { x: 1, y: 1 }]
  const points = { mode: 'points' }

  it('adds a point where it is pressed and drags it right away', async () => {
    const { plot, model, changes, handles, selects } = await setup(line(), points)
    down(plot, at(0.5, 0.8))
    expect(model.value).toEqual([{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }])
    move(at(0.4, 0.7))
    up()
    expect(model.value).toEqual([{ x: 0, y: 0 }, { x: 0.4, y: 0.7 }, { x: 1, y: 1 }])
    expect(changes).toHaveLength(1)
    await nextTick()
    expect(document.activeElement).toBe(handles()[1]!.element)
    expect(selects).toEqual([1])
  })

  it('takes the new point away again when the press is cancelled', async () => {
    const { plot, model, selects } = await setup(line(), points)
    down(plot, at(0.5, 0.8))
    window.dispatchEvent(pointer('pointercancel'))
    expect(model.value).toEqual(line())
    expect(selects).toEqual([1, null])
  })

  it('leaves the plot to scroll for a finger, and adds on a tap', async () => {
    const { plot, model } = await setup(line(), points)
    down(plot, { ...at(0.5, 0.8), pointerType: 'touch' })
    move({ ...at(0.5, 0.2), pointerType: 'touch' })
    expect(model.value).toEqual(line())
    down(plot, { ...at(0.5, 0.8), pointerType: 'touch' })
    plot.element.dispatchEvent(new MouseEvent('click', { bubbles: true, ...at(0.5, 0.8) }))
    expect((model.value as CurvePoint[])[1]).toEqual({ x: 0.5, y: 0.8 })
  })

  it('keeps points in order and the ends in place', async () => {
    const { plot, model } = await setup([{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }], points)
    down(plot, at(0.5, 0.5))
    move(at(3, 0.5))
    up()
    expect((model.value as CurvePoint[])[1]!.x).toBe(0.99)
    down(plot, at(0, 0))
    move(at(0.3, 0.2))
    up()
    expect((model.value as CurvePoint[])[0]).toEqual({ x: 0, y: 0.2 })
  })

  it('lets the ends move and go with fixed-ends off', async () => {
    const { handles, model } = await setup([{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }], { ...points, fixedEnds: false })
    await handles()[0]!.trigger('keydown', { key: 'ArrowRight', shiftKey: true })
    expect((model.value as CurvePoint[])[0]).toEqual({ x: 0.1, y: 0 })
    await handles()[0]!.trigger('keydown', { key: 'Delete' })
    expect(model.value).toEqual([{ x: 0.5, y: 0.5 }, { x: 1, y: 1 }])
    // Two are the least a curve has
    await handles()[0]!.trigger('keydown', { key: 'Delete' })
    expect(model.value).toHaveLength(2)
  })

  it('removes a point with Delete and hands the focus to a neighbor', async () => {
    const { handles, model } = await setup([{ x: 0, y: 0 }, { x: 0.5, y: 0.2 }, { x: 1, y: 1 }], points)
    const el = handles()[1]!.element as HTMLElement
    el.focus()
    await handles()[1]!.trigger('keydown', { key: 'Delete' })
    await nextTick()
    expect(model.value).toEqual(line())
    expect(document.activeElement).toBe(handles()[1]!.element)
    await handles()[0]!.trigger('keydown', { key: 'Backspace' })
    expect(model.value).toHaveLength(2)
  })

  it('works in the units of its domains', async () => {
    const { plot, handles, model } = await setup([{ x: 0, y: 0 }, { x: 255, y: 255 }], { ...points, xDomain: [0, 255], yDomain: [0, 255] })
    down(plot, at(0.5, 0.25))
    up()
    expect((model.value as CurvePoint[])[1]).toEqual({ x: 128, y: 64 })
    await handles()[1]!.trigger('keydown', { key: 'ArrowRight' })
    expect((model.value as CurvePoint[])[1]!.x).toBe(129)
  })

  it('adds on the curve with its button, up to max-points', async () => {
    const { w, model } = await setup(line(), { ...points, maxPoints: 3 })
    const add = w.get('button[aria-label="Add point"]')
    await add.trigger('click')
    expect(model.value).toEqual([{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }])
    expect(add.attributes('disabled')).toBeDefined()
    await w.get('button[aria-label="Remove point"]').trigger('click')
    expect(model.value).toEqual(line())
  })

  it('edits the selected point in its fields', async () => {
    const { w, handles, model } = await setup([{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }], { ...points, xLabel: 'Time', yLabel: 'Volume' })
    const [x, y] = w.findAll('input')
    expect(x!.attributes('disabled')).toBeDefined()
    await handles()[1]!.trigger('focus')
    await x!.setValue('0.75')
    await y!.setValue('9')
    expect((model.value as CurvePoint[])[1]).toEqual({ x: 0.75, y: 1 })
    expect(handles()[1]!.attributes('aria-valuetext')).toBe('Time 0.75, Volume 1')
  })

  it('exposes the value at x and draws a backdrop in the plot area', async () => {
    const { editor, w } = await setup(line(), { ...points, interpolation: 'linear' }, { backdrop: (s: { width: number; height: number }) => `${s.width}x${s.height}` })
    expect((editor.vm as unknown as { valueAt(x: number): number }).valueAt(0.3)).toBeCloseTo(0.3)
    expect(w.text()).toContain('400x212')
  })
})

describe('MCurveEditor preview', () => {
  it('plays to the end and stops', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout'] })
    const { w } = await setup([0, 0, 1, 1], { duration: 200 })
    const button = w.get('[data-curve-preview] button')
    expect(button.attributes('aria-label')).toBe('Play preview')
    await button.trigger('click')
    expect(button.attributes('aria-label')).toBe('Stop preview')
    vi.advanceTimersByTime(400)
    await nextTick()
    expect(button.attributes('aria-label')).toBe('Play preview')
    const mover = w.get('[data-curve-preview] .inset-0').element as HTMLElement
    expect(mover.style.transform).toBe('translateX(100.000%)')
  })

  it('plays after a change, unless told not to, and is off for points', async () => {
    const { w, handles } = await setup([0.2, 0, 0, 1])
    await handles()[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(w.find('button[aria-label="Stop preview"]').exists()).toBe(true)
    const quiet = await setup([0.2, 0, 0, 1], { playOnChange: false })
    await quiet.handles()[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(quiet.w.find('button[aria-label="Play preview"]').exists()).toBe(true)
    expect((await setup(undefined, { mode: 'points' })).w.find('[data-curve-preview]').exists()).toBe(false)
  })
})
