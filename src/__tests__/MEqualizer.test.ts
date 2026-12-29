import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import MEqualizer from '../components/MEqualizer.vue'
import MSelect from '../components/MSelect.vue'
import MSwitch from '../components/MSwitch.vue'
import { barsPath, frequencyAt, paintGains, snapGain, spectrumBars } from '../composables/_equalizerScale'
import {
  createEqualizerBands, createEqualizerNode, equalizerQ, equalizerResponse, presetGains, EQUALIZER_PRESETS, type EqualizerBand,
} from '../composables/equalizer'

enableAutoUnmount(afterEach)

describe('equalizer model', () => {
  it('makes standard or custom bands', () => {
    expect(createEqualizerBands().map((b) => b.frequency)).toEqual([31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000])
    for (const n of [5, 10, 15, 31] as const) expect(createEqualizerBands(n)).toHaveLength(n)
    expect(createEqualizerBands([100, 200], [3])).toEqual([{ frequency: 100, gain: 3 }, { frequency: 200, gain: 0 }])
  })

  it('reads a preset off its curve or its list', () => {
    const bands = createEqualizerBands([50, 100, 200, 400, 9000])
    expect(presetGains({ id: 'a', gains: [[400, 0], [100, 6]] }, bands).map((g) => +g.toFixed(3))).toEqual([6, 6, 3, 0, 0])
    expect(presetGains({ id: 'a', gains: [1, 2] }, bands)).toEqual([1, 2, 0, 0, 0])
    expect(presetGains({ id: 'a', gains: [] }, bands)).toEqual([0, 0, 0, 0, 0])
  })

  it('has unique built-in presets within 12 dB', () => {
    expect(new Set(EQUALIZER_PRESETS.map((p) => p.id)).size).toBe(EQUALIZER_PRESETS.length)
    for (const p of EQUALIZER_PRESETS) for (const g of presetGains(p, createEqualizerBands(31))) expect(Math.abs(g)).toBeLessThanOrEqual(12)
  })

  it('widens a band to its neighbors', () => {
    const octave = createEqualizerBands([500, 1000, 2000])
    expect(equalizerQ(octave, 1)).toBeCloseTo(1.414, 2)
    expect(equalizerQ([{ frequency: 1000, gain: 0, q: 4 }], 0)).toBe(4)
    expect(equalizerQ(createEqualizerBands([1000]), 0)).toBeCloseTo(1.414, 2)
  })

  it('computes what the filters do', () => {
    const near = (bands: EqualizerBand[], f: number, o = {}) => equalizerResponse(bands, [f], o)[0]!
    expect(near(createEqualizerBands(10), 440)).toBeCloseTo(0, 6)
    expect(near([{ frequency: 1000, gain: 6 }], 1000)).toBeCloseTo(6, 6)
    expect(near([{ frequency: 1000, gain: 6 }], 20)).toBeCloseTo(0, 1)
    expect(near([{ frequency: 1000, gain: 6 }], 1000, { preamp: -6 })).toBeCloseTo(0, 6)
    expect(near([{ frequency: 200, gain: 6, type: 'lowshelf' }], 5)).toBeCloseTo(6, 1)
    expect(near([{ frequency: 200, gain: 6, type: 'lowshelf' }], 10000)).toBeCloseTo(0, 1)
    expect(near([{ frequency: 2000, gain: -6, type: 'highshelf' }], 20000)).toBeCloseTo(-6, 1)
    expect(near([{ frequency: 2000, gain: -6, type: 'highshelf' }], 20)).toBeCloseTo(0, 1)
    expect(near([{ frequency: 1000, gain: 6 }, { frequency: 1500, gain: 6 }], 1200)).toBeGreaterThan(6)
  })

  it('places frequencies, gains, strokes and spectrum bars', () => {
    const bands = createEqualizerBands([100, 400])
    expect(frequencyAt(0.25, bands)).toBeCloseTo(100)
    expect(frequencyAt(0.5, bands)).toBeCloseTo(200)
    expect(frequencyAt(1, bands)).toBeCloseTo(800)
    expect(frequencyAt(0.5, [])).toBe(0)
    expect(snapGain(3.26, -12, 12, 0.5)).toBe(3.5)
    expect(Object.is(snapGain(-0.1, -12, 12, 0.5), 0)).toBe(true)
    expect(snapGain(40, -12, 12, 0.5)).toBe(12)
    expect(paintGains(null, 2, 4)).toEqual([[2, 4]])
    expect(paintGains({ index: 3, gain: 0 }, 0, 6)).toEqual([[2, 2], [1, 4], [0, 6]])
    const data = new Uint8Array(1024)
    data[Math.round((200 / 24000) * 1024)] = 255
    const levels = spectrumBars(data, 4, bands, 48000)
    expect(Math.max(...levels)).toBe(1)
    expect(spectrumBars(new Uint8Array(0), 2, bands, 48000)).toEqual([0, 0])
    expect(barsPath([0, 0.5], 1000)).toBe('M560.0,1000V500.0h380.0V1000Z')
  })
})

function fakeContext() {
  const param = (value = 0) => {
    const p = {
      value,
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn((v: number) => { p.value = v }),
      setTargetAtTime: vi.fn((v: number) => { p.value = v }),
    }
    return p
  }
  const node = (extra: object) => {
    const n = { to: null as unknown, connect: vi.fn((x: unknown) => { n.to = x }), disconnect: vi.fn(() => { n.to = null }), ...extra }
    return n
  }
  const filters: ReturnType<typeof filter>[] = []
  const filter = () => node({ type: 'lowpass', frequency: param(350), Q: param(1), gain: param() }) as ReturnType<typeof node> & { type: string; frequency: ReturnType<typeof param>; Q: ReturnType<typeof param>; gain: ReturnType<typeof param> }
  return {
    filters,
    ctx: {
      currentTime: 0, sampleRate: 48000,
      createGain: () => node({ gain: param(1) }),
      createBiquadFilter: () => { const f = filter(); filters.push(f); return f },
    } as unknown as BaseAudioContext,
  }
}

describe('createEqualizerNode', () => {
  it('chains the preamp and one filter per band', () => {
    const { ctx, filters } = fakeContext()
    const eq = createEqualizerNode(ctx, [{ frequency: 100, gain: 3, type: 'lowshelf' }, { frequency: 90000, gain: -2 }], { preamp: -20 })
    const input = eq.input as unknown as { to: unknown; gain: { value: number } }
    expect(input.to).toBe(filters[0])
    expect(filters[0]!.to).toBe(filters[1])
    expect(filters[1]!.to).toBe(eq.output)
    expect(filters.map((f) => [f.type, f.frequency.value, f.gain.value])).toEqual([['lowshelf', 100, 3], ['peaking', 24000, -2]])
    expect(input.gain.value).toBeCloseTo(0.1)
  })

  it('glides to new gains, rebuilds for new bands, bypasses and lets go', () => {
    const { ctx, filters } = fakeContext()
    const eq = createEqualizerNode(ctx, createEqualizerBands([100, 200]))
    eq.setBands(createEqualizerBands([100, 200], [5, 0]))
    expect(filters).toHaveLength(2)
    expect(filters[0]!.gain.setTargetAtTime).toHaveBeenCalledWith(5, 0, expect.any(Number))
    eq.setPreamp(-6)
    eq.setBypass(true)
    expect(filters[0]!.gain.value).toBe(0)
    expect((eq.input as unknown as { gain: { value: number } }).gain.value).toBe(1)
    eq.setBypass(false)
    expect(filters[0]!.gain.value).toBe(5)
    eq.setBands(createEqualizerBands([100, 200, 400]))
    expect(filters).toHaveLength(5)
    expect(filters[0]!.disconnect).toHaveBeenCalled()
    eq.setBands([])
    expect((eq.input as unknown as { to: unknown }).to).toBe(eq.output)
    eq.disconnect()
    expect((eq.input as unknown as { to: unknown }).to).toBeNull()
  })
})

const at = (type: string, x: number, y: number, o: PointerEventInit = {}) =>
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', bubbles: true, ...o })

/** Four bands, 100px each, on a plot 240px tall: 10px a dB, 0 dB at 120 */
function equalizer(props: Record<string, unknown> = {}, options: Record<string, unknown> = {}) {
  const w = mount(MEqualizer, {
    attachTo: document.body,
    props: {
      modelValue: createEqualizerBands([100, 400, 1600, 6400]),
      'onUpdate:modelValue': (v: EqualizerBand[]) => w.setProps({ modelValue: v }),
      ...props,
    } as never,
    ...options,
  })
  for (const a of w.findAll('.m3-eq-area')) a.element.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 240, right: 400, bottom: 240, x: 0, y: 0, toJSON() {} }) as DOMRect
  const area = () => w.get('.m3-eq-screen .m3-eq-area')
  const down = async (x: number, y: number, o: PointerEventInit = {}) => { area().element.dispatchEvent(at('pointerdown', x, y, o)); await nextTick() }
  const move = async (x: number, y: number, o: PointerEventInit = {}) => { window.dispatchEvent(at('pointermove', x, y, o)); await nextTick() }
  const up = async (x = 0, y = 0) => { window.dispatchEvent(at('pointerup', x, y)); await nextTick() }
  const gains = () => (w.props('modelValue') as EqualizerBand[]).map((b) => b.gain)
  const slider = (i: number) => w.get(`[data-eq-index="${i}"]`)
  return { w, down, move, up, gains, slider }
}

describe('MEqualizer', () => {
  it('is a group of vertical sliders named by frequency', () => {
    const { w, slider } = equalizer({ modelValue: [{ frequency: 100, gain: 3, label: 'Bass' }, { frequency: 1600, gain: -1.5 }], label: 'Living room' })
    expect(w.attributes('role')).toBe('group')
    expect(w.attributes('aria-label')).toBe('Living room')
    expect(slider(0).attributes()).toMatchObject({
      role: 'slider', 'aria-orientation': 'vertical', 'aria-label': 'Bass, 100 Hz', 'aria-valuemin': '-12', 'aria-valuemax': '12', 'aria-valuenow': '3', 'aria-valuetext': '+3 dB',
    })
    expect(slider(1).attributes('aria-label')).toBe('1.6 kHz')
    expect(w.find('[data-eq-index="-1"]').exists()).toBe(false)
  })

  it('has one Tab stop; arrows move between bands and change the gain', async () => {
    const { w, slider, gains } = equalizer({ preamp: 0, 'onUpdate:preamp': () => {} })
    expect(w.findAll('[role="slider"]').map((s) => s.attributes('tabindex'))).toEqual(['-1', '0', '-1', '-1', '-1'])
    ;(slider(0).element as HTMLElement).focus()
    await slider(0).trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(slider(1).element)
    expect(slider(1).attributes('tabindex')).toBe('0')
    for (const [key, g] of [['ArrowUp', 0.5], ['PageUp', 3.5], ['ArrowDown', 3], ['End', 12], ['Home', -12], ['Delete', 0], ['PageDown', -3]] as const) {
      await slider(1).trigger('keydown', { key })
      expect(gains()[1]).toBe(g)
    }
    expect(w.emitted('change')).toBeUndefined()
    await slider(1).trigger('keyup', { key: 'PageDown' })
    expect(w.emitted('change')).toHaveLength(1)
    await slider(0).trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(slider(-1).element)
  })

  it('sets the band pressed, and paints the ones a stroke crosses', async () => {
    const { w, down, move, up, gains } = equalizer()
    await down(50, 60)
    expect(gains()).toEqual([6, 0, 0, 0])
    await move(350, 120)
    expect(gains()).toEqual([6, 4, 2, 0])
    expect(w.emitted('change')).toBeUndefined()
    await up()
    expect(w.emitted('change')).toHaveLength(1)
    expect(w.emitted('change')![0]![0]).toMatchObject({ preamp: 0, bypass: false, preset: null })
  })

  it('keeps to one band without paint, and does not jump when a handle is taken', async () => {
    const { down, move, up, gains, w } = equalizer({ paint: false })
    await down(50, 112)
    expect(gains()).toEqual([0, 0, 0, 0])
    await move(250, 92)
    expect(gains()).toEqual([2, 0, 0, 0])
    await up()
    expect(w.emitted('change')).toHaveLength(1)
  })

  it('never writes into the bands it was given', async () => {
    const bands = createEqualizerBands([100, 400])
    const { down, move, up } = equalizer({ modelValue: bands })
    await down(50, 20)
    await move(350, 20)
    await up()
    expect(bands.map((b) => b.gain)).toEqual([0, 0])
  })

  it('Escape and pointercancel undo the drag', async () => {
    const { w, down, move, gains } = equalizer()
    await down(50, 60)
    await move(350, 20)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(gains()).toEqual([0, 0, 0, 0])
    await down(50, 60)
    window.dispatchEvent(at('pointercancel', 0, 0))
    await nextTick()
    expect(gains()).toEqual([0, 0, 0, 0])
    expect(w.emitted('change')).toBeUndefined()
  })

  it('a double click takes a band to 0 dB', async () => {
    const { down, up, gains } = equalizer({ modelValue: createEqualizerBands([100, 400], [6, 6]) })
    await down(50, 60)
    await up()
    expect(gains()).toEqual([6, 6])
    await down(50, 60)
    await up()
    expect(gains()).toEqual([0, 6])
  })

  it('applies presets with their preamp, and knows which one it is on', async () => {
    const onPreamp = vi.fn()
    const mine = { id: 'mine', label: 'Car', gains: [1, 2, 3, 4], preamp: -4 }
    const { w, gains } = equalizer({ preamp: 0, 'onUpdate:preamp': onPreamp, presets: [...EQUALIZER_PRESETS, mine] })
    const select = w.getComponent(MSelect)
    expect(select.props('modelValue')).toBe('flat')
    expect(select.props('options').map((o) => o.label)).toEqual(expect.arrayContaining(['Flat', 'Bass boost', 'Car']))
    select.vm.$emit('update:modelValue', 'mine')
    await nextTick()
    expect(gains()).toEqual([1, 2, 3, 4])
    expect(onPreamp).toHaveBeenCalledWith(-4)
    expect(select.props('modelValue')).toBe('mine')
    expect(w.emitted('preset')![0]![0]).toMatchObject({ id: 'mine' })
    expect(w.emitted('change')![0]![0]).toMatchObject({ preset: 'mine', preamp: -4 })
    await w.setProps({ modelValue: createEqualizerBands([100, 400, 1600, 6400], [9]) })
    expect(select.props('options')[0]).toMatchObject({ label: 'Custom', disabled: true })
  })

  it('resets, and hides what is turned off', async () => {
    const { w, gains } = equalizer({ modelValue: createEqualizerBands([100, 400], [3, 4]) })
    await w.get('button[aria-label="Reset to 0 dB"]').trigger('click')
    expect(gains()).toEqual([0, 0])
    expect(w.emitted('change')).toHaveLength(1)
    await w.setProps({ presets: false, showBypass: false, showReset: false })
    expect(w.find('.m3-eq-header').exists()).toBe(false)
  })

  it('bypasses', async () => {
    const { w } = equalizer()
    const sw = w.getComponent(MSwitch)
    expect(sw.props('modelValue')).toBe(true)
    sw.vm.$emit('update:modelValue', false)
    await nextTick()
    expect(w.emitted('update:bypass')).toEqual([[true]])
    expect(w.classes()).toContain('m3-eq-off')
    expect(w.emitted('change')![0]![0]).toMatchObject({ bypass: true })
  })

  it('works without v-model', async () => {
    const w = mount(MEqualizer, { attachTo: document.body })
    expect(w.findAll('[role="slider"]')).toHaveLength(10)
    const s = w.get('[data-eq-index="0"]')
    await s.trigger('keydown', { key: 'ArrowUp' })
    await s.trigger('keydown', { key: 'ArrowUp' })
    expect(s.attributes('aria-valuenow')).toBe('1')
  })

  it('follows bands changed in place', async () => {
    const bands = reactive(createEqualizerBands([100, 400]))
    const { slider } = equalizer({ modelValue: bands })
    bands[0]!.gain = 5
    await nextTick()
    expect(slider(0).attributes('aria-valuenow')).toBe('5')
  })

  it('does nothing disabled or read-only', async () => {
    for (const state of ['disabled', 'readonly']) {
      const { w, down, up, slider } = equalizer({ [state]: true })
      await down(50, 20)
      await up()
      await slider(0).trigger('keydown', { key: 'ArrowUp' })
      expect(w.emitted('update:modelValue')).toBeUndefined()
      expect(slider(0).attributes('tabindex')).toBe(state === 'disabled' ? '-1' : '0')
      w.unmount()
    }
  })

  it('draws no bands, one and thirty-one without a NaN', () => {
    for (const modelValue of [[], createEqualizerBands([1000], [3]), createEqualizerBands(31)]) {
      for (const curve of ['smooth', 'response', 'none']) {
        const { w } = equalizer({ modelValue, curve, presets: false, showBypass: false, showReset: false })
        expect(w.element.outerHTML).not.toContain('NaN')
        expect(w.find('[data-eq-curve]').exists()).toBe(modelValue.length > 0 && curve !== 'none')
        w.unmount()
      }
    }
  })

  it('draws levels, and reads an analyser every frame until it goes away', async () => {
    const d = (w: ReturnType<typeof equalizer>['w']) => w.get('[data-eq-spectrum]').attributes('d')
    const { w } = equalizer({ spectrum: [0.5, 1] })
    expect(d(w)).toMatch(/^M/)
    await w.setProps({ spectrum: null })
    expect(d(w)).toBe('')
    const analyser = { frequencyBinCount: 512, context: { sampleRate: 48000 }, getByteFrequencyData: vi.fn((a: Uint8Array) => { a.fill(128) }) }
    await w.setProps({ spectrum: reactive(analyser) })
    await vi.waitFor(() => expect(analyser.getByteFrequencyData.mock.calls.length).toBeGreaterThan(1))
    expect(d(w)).toMatch(/^M/)
    w.unmount()
    const calls = analyser.getByteFrequencyData.mock.calls.length
    await new Promise((r) => setTimeout(r, 60))
    expect(analyser.getByteFrequencyData.mock.calls.length).toBe(calls)
  })
})
