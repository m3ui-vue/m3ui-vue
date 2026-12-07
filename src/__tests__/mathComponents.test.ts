import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MMath from '../components/MMath.vue'
import MMathField from '../components/MMathField.vue'
import MMatrix from '../components/MMatrix.vue'
import MFunctionPlot, { type PlotPoint, type PlotViewport } from '../components/MFunctionPlot.vue'

describe('MMath', () => {
  it('typesets TeX and plain expressions', () => {
    const w = mount(MMath, { props: { tex: '\\frac{a}{b}' } })
    expect(w.find('.katex').exists()).toBe(true)
    expect(w.html()).toContain('mfrac')
    const e = mount(MMath, { props: { expr: 'sqrt(x)/2', display: true } })
    expect(e.element.tagName).toBe('DIV')
    expect(e.find('.katex-display').exists()).toBe(true)
  })

  it('shows broken TeX as its source and reports the error', async () => {
    const w = mount(MMath, { props: { tex: '\\frac{a' } })
    await nextTick()
    expect(w.find('.text-error').text()).toBe('\\frac{a')
    expect(w.emitted('error')![0]![0]).toBeTruthy()
    await w.setProps({ tex: 'a' })
    expect(w.emitted('error')!.at(-1)![0]).toBeNull()
  })
})

describe('MMathField', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const setup = (props: Record<string, unknown> = {}) => {
    const w = mount(MMathField, {
      props: { label: 'f(x)', modelValue: '', 'onUpdate:modelValue': (v: string) => w.setProps({ modelValue: v }), ...props },
      attachTo: document.body,
    })
    return w
  }

  it('parses as you type and previews the TeX', async () => {
    const w = setup()
    await w.find('input').setValue('x^2/2')
    const parsed = w.emitted('parsed')!.at(-1)![0] as { tex: string; error: unknown }
    expect(parsed.tex).toBe('\\frac{x^{2}}{2}')
    expect(parsed.error).toBeNull()
    expect(w.find('.m3-math-field-preview .katex').exists()).toBe(true)
    w.unmount()
  })

  it('shows a parse error only after a pause in typing', async () => {
    const w = setup()
    await w.find('input').setValue('2 + ')
    expect(w.text()).not.toContain('Invalid expression')
    vi.advanceTimersByTime(800)
    await nextTick()
    expect(w.text()).toContain('Invalid expression')
    await w.find('input').setValue('2 + 3')
    expect(w.text()).not.toContain('Invalid expression')
    w.unmount()
  })

  it('types keyboard keys at the caret, inside the parentheses', async () => {
    const w = setup({ keyboard: 'always', modelValue: '2' })
    const input = w.find('input').element as HTMLInputElement
    input.focus()
    input.setSelectionRange(1, 1)
    await w.findAll('button.m3-math-key').find((b) => b.text() === '×')!.trigger('click')
    expect(w.props('modelValue')).toBe('2*')
    await nextTick()
    // f(x) page: sin() leaves the caret between the parentheses
    await w.findAll('[role=tab]')[1]!.trigger('click')
    await w.findAll('button.m3-math-key').find((b) => b.text() === 'sin')!.trigger('click')
    await nextTick()
    expect(w.props('modelValue')).toBe('2*sin()')
    expect(input.selectionStart).toBe(6)
    w.unmount()
  })
})

describe('MMatrix', () => {
  const setup = (modelValue: number[][], props: Record<string, unknown> = {}) => {
    const w = mount(MMatrix, {
      props: { modelValue, 'onUpdate:modelValue': (v: number[][]) => w.setProps({ modelValue: v }), ...props },
      attachTo: document.body,
    })
    return w
  }
  const value = (w: ReturnType<typeof setup>) => w.props('modelValue') as number[][]

  it('takes numbers, fractions and expressions, and keeps what is typed while it is incomplete', async () => {
    const w = setup([[1, 2], [3, 4]])
    const cells = w.findAll('input')
    await cells[0]!.setValue('1/3')
    expect(value(w)[0]![0]).toBeCloseTo(1 / 3)
    await cells[1]!.setValue('2^')
    expect(value(w)[0]![1]).toBe(2)
    expect(cells[1]!.attributes('aria-invalid')).toBe('true')
    await cells[1]!.trigger('blur')
    expect((cells[1]!.element as HTMLInputElement).value).toBe('2')
    expect((cells[0]!.element as HTMLInputElement).value).toBe('1/3')
    w.unmount()
  })

  it('fills from a pasted block, growing when resizable', async () => {
    const w = setup([[0]], { resizable: true })
    const paste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => '1\t2\n3\t4\n' } })
    w.find('input').element.dispatchEvent(paste)
    await nextTick()
    expect(value(w)).toEqual([[1, 2], [3, 4]])
    w.unmount()
  })

  it('adds and removes rows and columns', async () => {
    const w = setup([[1, 2]], { resizable: true })
    await w.find('[aria-label="Add row"]').trigger('click')
    expect(value(w)).toEqual([[1, 2], [0, 0]])
    await w.find('[aria-label="Remove column"]').trigger('click')
    expect(value(w)).toEqual([[1], [0]])
    w.unmount()
  })

  it('moves between cells with the arrow keys and Enter', async () => {
    const w = setup([[1, 2], [3, 4]])
    const cells = w.findAll('input')
    ;(cells[0]!.element as HTMLInputElement).focus()
    await cells[0]!.trigger('keydown', { key: 'Enter' })
    expect(document.activeElement).toBe(cells[2]!.element)
    await cells[2]!.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(cells[0]!.element)
    w.unmount()
  })

  it('shows the determinant, and the inverse with its steps', async () => {
    const w = setup([[2, 1], [1, 1]], { tools: true })
    const chip = (label: string) => w.findAll('button').find((b) => b.text().includes(label))!
    await chip('Determinant').trigger('click')
    expect(w.text()).toContain('det(A) =')
    expect(w.text()).toContain('1')
    await chip('Inverse').trigger('click')
    await w.findAll('button').find((b) => b.text().startsWith('Steps') || b.text().includes('Steps'))!.trigger('click')
    expect(w.text()).toContain('R1 ← 1/2·R1')
    expect(w.text()).toContain('−1')
    w.unmount()
  })

  it('says a singular matrix has no inverse', async () => {
    const w = setup([[1, 2], [2, 4]], { tools: ['inverse'] })
    await w.findAll('button').find((b) => b.text().includes('Inverse'))!.trigger('click')
    expect(w.text()).toContain('Not invertible')
    w.unmount()
  })
})

describe('MFunctionPlot', () => {
  const size = (w: number, h: number) => {
    const proto = HTMLElement.prototype
    const cw = Object.getOwnPropertyDescriptor(proto, 'clientWidth')
    const ch = Object.getOwnPropertyDescriptor(proto, 'clientHeight')
    Object.defineProperty(proto, 'clientWidth', { configurable: true, get() { return this.classList?.contains('m3-function-plot') ? w : 0 } })
    Object.defineProperty(proto, 'clientHeight', { configurable: true, get() { return this.classList?.contains('m3-function-plot') ? h : 0 } })
    return () => {
      if (cw) Object.defineProperty(proto, 'clientWidth', cw)
      if (ch) Object.defineProperty(proto, 'clientHeight', ch)
    }
  }
  let restore: () => void
  beforeEach(() => { restore = size(400, 200) })
  afterEach(() => restore())

  const setup = (props: Record<string, unknown> = {}) => {
    let first: PlotViewport | null = null
    // eslint-disable-next-line prefer-const
    let w: ReturnType<typeof mount<typeof MFunctionPlot>> | undefined
    w = mount(MFunctionPlot, {
      props: {
        'onUpdate:viewport': (v: PlotViewport) => (w ? w.setProps({ viewport: v }) : (first = v)),
        'onUpdate:points': (v: PlotPoint[]) => w!.setProps({ points: v }),
        ...props,
      },
      attachTo: document.body,
    })
    if (first) w.setProps({ viewport: first })
    const el = w.element as HTMLElement
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 200, right: 400, bottom: 200, x: 0, y: 0, toJSON() {} })
    return w
  }

  it('fits the y range to keep the axes equal', async () => {
    const w = setup({ functions: [{ fn: 'x^2' }] })
    await nextTick()
    const v = w.emitted('update:viewport')!.at(-1)![0] as PlotViewport
    expect(v.xMax - v.xMin).toBe(20)
    expect(v.yMax - v.yMin).toBe(10)
    w.unmount()
  })

  it('draws curves and breaks them at poles', async () => {
    const w = setup({ functions: [{ fn: 'sin(x)' }, { fn: '1/x' }, { r: '2' }] })
    await nextTick()
    const paths = w.findAll('path').map((p) => p.attributes('d') ?? '')
    expect(paths).toHaveLength(3)
    // 1/x: two runs, one each side of 0
    expect(paths[1]!.match(/M/g)).toHaveLength(2)
    w.unmount()
  })

  it('zooms and pans with the keys', async () => {
    const w = setup({ functions: [{ fn: 'x' }] })
    await nextTick()
    w.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await nextTick()
    const v = w.props('viewport') as PlotViewport
    expect(v.xMin).toBeGreaterThan(-10)
    w.unmount()
  })

  it('zooms with Ctrl + wheel only by default', async () => {
    const w = setup({ functions: [{ fn: 'x' }] })
    await nextTick()
    const span = () => { const v = w.props('viewport') as PlotViewport; return v.xMax - v.xMin }
    w.element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 200, clientY: 100, cancelable: true }))
    await nextTick()
    expect(span()).toBe(20)
    // happy-dom's WheelEvent drops ctrlKey and the coordinates from its init
    const ctrl = new WheelEvent('wheel', { deltaY: -100, clientX: 200, clientY: 100, cancelable: true })
    Object.defineProperties(ctrl, { ctrlKey: { value: true }, clientX: { value: 200 }, clientY: { value: 100 } })
    w.element.dispatchEvent(ctrl)
    await nextTick()
    expect(span()).toBeLessThan(20)
    w.unmount()
  })

  it('pans with a drag', async () => {
    const w = setup({ functions: [{ fn: 'x' }] })
    await nextTick()
    const ev = (type: string, x: number) => w.element.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: 100, pointerId: 1, pointerType: 'mouse', button: 0 }))
    ev('pointerdown', 200)
    ev('pointermove', 210)
    ev('pointermove', 300)
    ev('pointerup', 300)
    await nextTick()
    const v = w.props('viewport') as PlotViewport
    // 100px at 20 units / 400px = 5 units to the left
    expect(v.xMin).toBeCloseTo(-15)
    w.unmount()
  })

  it('drags a draggable point, snapped', async () => {
    const w = setup({ points: [{ x: 0, y: 0, draggable: true }], pointSnap: 1 })
    await nextTick()
    const hit = w.find('[data-plot-point="0"]').element
    hit.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 100, pointerId: 1, pointerType: 'mouse', button: 0 }))
    w.element.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 260, clientY: 60, pointerId: 1, pointerType: 'mouse' }))
    await nextTick()
    const p = (w.props('points') as PlotPoint[])[0]!
    expect(p).toMatchObject({ x: 3, y: 2 })
    expect((w.props('viewport') as PlotViewport).xMin).toBe(-10)
    w.unmount()
  })

  it('traces the curve under the pointer', async () => {
    const w = setup({ functions: [{ fn: 'x' }] })
    await nextTick()
    // x = 2 at px 240; y = 2 at py 60 (the view is −10..10 by −5..5)
    w.element.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 240, clientY: 62, pointerId: 1, pointerType: 'mouse' }))
    await nextTick()
    expect(w.text()).toContain('(2, 2)')
    w.unmount()
  })

  it('marks roots and extremes', async () => {
    const w = setup({ functions: [{ fn: 'x^2 - 4' }], keyPoints: true })
    await nextTick()
    // roots at ±2, minimum at (0, -4) = also the y intercept
    expect(w.findAll('.m3-plot-keypoint')).toHaveLength(3)
    w.unmount()
  })
})
