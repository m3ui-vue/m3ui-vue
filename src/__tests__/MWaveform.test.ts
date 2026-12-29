import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MWaveform, { type WaveformRegion } from '../components/MWaveform.vue'
import { useMediaPlayer } from '../composables/useMediaPlayer'

// 500px wide and 100 seconds long: 5px per second at zoom 1
const W = 500
const peaks = Array.from({ length: 1000 }, (_, i) => Math.abs(Math.sin(i / 20)))
let wrapper: VueWrapper<any>

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(W)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(120)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: W, bottom: 120, width: W, height: 120, x: 0, y: 0, toJSON() {} } as DOMRect)
})
afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

async function make(props: Record<string, unknown> = {}, slots = {}) {
  wrapper = mount(MWaveform as any, { props: { peaks, duration: 100, ...props }, slots, attachTo: document.body })
  await nextTick()
  return wrapper
}
const pointer = (target: EventTarget, type: string, x: number, init: PointerEventInit = {}) =>
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, pointerType: 'mouse', clientX: x, clientY: 50, ...init }))
async function drag(el: Element, from: number, to: number, init: PointerEventInit = {}, release = true) {
  pointer(el, 'pointerdown', from, init)
  pointer(window, 'pointermove', (from + to) / 2, init)
  pointer(window, 'pointermove', to, init)
  if (release) pointer(window, 'pointerup', to, init)
  await nextTick()
}
const stage = () => wrapper.find('[data-wave-stage]').element
const slider = () => wrapper.find('[role=slider][aria-label="Seek"]')
const key = (w: { trigger: any }, k: string, more = {}) => w.trigger('keydown', { key: k, ...more })
const last = (e: string) => wrapper.emitted(e)?.at(-1)?.[0] as any

describe('MWaveform', () => {
  it('is a labeled group with a seek slider', async () => {
    await make({ currentTime: 25 })
    expect(wrapper.attributes('role')).toBe('group')
    expect(wrapper.attributes('aria-label')).toBe('Audio waveform')
    expect(slider().attributes()).toMatchObject({ 'aria-valuenow': '25', 'aria-valuemax': '100', 'aria-valuetext': '0:25 of 1:40', tabindex: '0' })
    expect(wrapper.find('[data-wave-playhead]').attributes('style')).toContain('125px')
  })

  it('takes attributes and classes on the root', async () => {
    wrapper = mount(MWaveform, { attrs: { class: 'mine', id: 'w' } })
    expect(wrapper.element.id).toBe('w')
    expect(wrapper.classes()).toContain('mine')
  })

  it('seeks with a click, a drag, and only once each', async () => {
    await make()
    const el = stage()
    pointer(el, 'pointerdown', 100)
    pointer(window, 'pointerup', 100)
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100 }))
    expect(last('update:currentTime')).toBe(20)
    expect(wrapper.emitted('seek')).toEqual([[20]])
    await drag(el, 100, 300)
    expect(last('update:currentTime')).toBe(60)
    expect(wrapper.emitted('seek')).toHaveLength(2)
  })

  it('goes back when a drag is cancelled with Escape or by the browser', async () => {
    await make({ currentTime: 10 })
    await drag(stage(), 100, 300, {}, false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(last('update:currentTime')).toBe(10)
    expect(wrapper.emitted('seek')).toBeUndefined()
    await drag(stage(), 100, 300, {}, false)
    pointer(window, 'pointercancel', 300)
    expect(last('update:currentTime')).toBe(10)
  })

  it('leaves a finger moving up or down to the page', async () => {
    await make()
    const touch = { pointerType: 'touch' }
    pointer(stage(), 'pointerdown', 100, touch)
    pointer(window, 'pointermove', 102, { ...touch, clientY: 80 })
    pointer(window, 'pointermove', 200, { ...touch, clientY: 90 })
    expect(wrapper.emitted('update:currentTime')).toBeUndefined()
  })

  it('seeks and zooms from the keyboard', async () => {
    await make({ keyStep: 2 })
    await key(slider(), 'ArrowRight')
    expect(last('seek')).toBe(2)
    await key(slider(), 'PageUp')
    expect(last('seek')).toBe(12)
    await key(slider(), 'End')
    expect(last('seek')).toBe(100)
    await key(slider(), 'ArrowRight')
    expect(last('seek')).toBe(100)
    await key(slider(), 'Home')
    await key(slider(), 'ArrowLeft')
    expect(last('seek')).toBe(0)
    await key(slider(), '+')
    expect(last('update:zoom')).toBeCloseTo(1.6)
    await key(slider(), '0')
    expect(last('update:zoom')).toBe(1)
  })

  it('zooms: a map appears, and it never goes under 1 or over the closest zoom', async () => {
    await make({ zoom: 4 })
    expect(wrapper.find('[data-wave-map]').exists()).toBe(true)
    expect(wrapper.find('[data-wave-window]').attributes('style')).toContain('width: 25%')
    wrapper.vm.zoomToRange(10, 10.001)
    expect(last('update:zoom')).toBe(400)
    wrapper.vm.fit()
    wrapper.vm.zoomOut()
    expect(last('update:zoom')).toBe(1)
  })

  it('scrolls by dragging the map', async () => {
    await make({ zoom: 4 })
    pointer(wrapper.find('[data-wave-map]').element, 'pointerdown', 250)
    // The window's middle comes to the pointer
    expect(wrapper.find('.m3-waveform__scroller').element.scrollLeft).toBe(750)
    pointer(window, 'pointerup', 250)
  })

  it('zooms at the pointer with Ctrl + wheel, and leaves a plain wheel to the page', async () => {
    await make()
    const el = wrapper.find('.m3-waveform__scroller').element
    const wheel = (ctrlKey: boolean) => {
      const e = new WheelEvent('wheel', { deltaY: -200, cancelable: true })
      Object.defineProperties(e, { ctrlKey: { value: ctrlKey }, clientX: { value: 250 } })
      el.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(wheel(false)).toBe(false)
    expect(wrapper.emitted('update:zoom')).toBeUndefined()
    expect(wheel(true)).toBe(true)
    expect(last('update:zoom')).toBeGreaterThan(1)
  })

  describe('regions', () => {
    const regions: WaveformRegion[] = [{ id: 'a', start: 10, end: 30, label: 'Intro' }, { id: 'b', start: 50, end: 60, locked: true }]

    it('are named groups, sliders for their place and their edges', async () => {
      await make({ regions })
      const a = wrapper.find('[data-region=a]')
      expect(a.attributes('aria-label')).toBe('Intro')
      expect(a.findAll('[role=slider]').map((s) => s.attributes('aria-label'))).toEqual(['Intro', 'Start of Intro', 'End of Intro'])
      expect(a.find('[role=slider]').attributes('aria-valuetext')).toBe('0:10 to 0:30')
      expect(wrapper.find('[data-region=b]').findAll('[role=slider]')).toHaveLength(1)
    })

    it('move and resize without touching the given array', async () => {
      const copy = JSON.parse(JSON.stringify(regions))
      await make({ regions })
      await drag(wrapper.find('[data-region=a]').element, 100, 200)
      expect(last('update:regions')[0]).toMatchObject({ id: 'a', start: 30, end: 50 })
      expect(last('region-change')).toMatchObject({ id: 'a', start: 30 })
      expect(wrapper.emitted('update:regions')).toHaveLength(1)
      await drag(wrapper.find('[data-region=a] [data-edge=end]').element, 150, 50)
      // Not past its own start
      expect(last('update:regions')[0]).toMatchObject({ start: 30, end: 30.1 })
      expect(regions).toEqual(copy)
    })

    it('update while dragging with live, and Escape puts them back', async () => {
      await make({ regions, live: true })
      await drag(wrapper.find('[data-region=a]').element, 100, 200, {}, false)
      expect(last('update:regions')[0].start).toBe(30)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(last('update:regions')[0].start).toBe(10)
    })

    it('are added by dragging and with Enter, but not by a tiny drag', async () => {
      await make({ creatable: true, createId: () => 'n', minRegion: 2 })
      await drag(stage(), 100, 200)
      expect(last('region-create')).toEqual({ id: 'n', start: 20, end: 40 })
      expect(last('update:regions')).toHaveLength(1)
      expect(last('update:selectedRegion')).toBe('n')
      expect(wrapper.emitted('seek')).toBeUndefined()
      await drag(stage(), 300, 305)
      expect(wrapper.emitted('region-create')).toHaveLength(1)
      await key(slider(), 'Enter')
      expect(last('region-create')).toEqual({ id: 'n', start: 0, end: 10 })
    })

    it('are nudged and removed from the keyboard; locked ones and readonly stay', async () => {
      await make({ regions })
      const a = wrapper.find('[data-region=a] [role=slider]')
      await key(a, 'ArrowRight', { shiftKey: true })
      expect(last('region-change')).toMatchObject({ start: 11, end: 31 })
      await key(a, 'Delete')
      expect(last('region-remove').id).toBe('a')
      expect(last('update:regions').map((r: WaveformRegion) => r.id)).toEqual(['b'])
      const n = wrapper.emitted('update:regions')!.length
      await key(wrapper.find('[data-region=b] [role=slider]'), 'Delete')
      await wrapper.setProps({ readonly: true, regions: [regions[0]] })
      await key(wrapper.find('[data-region=a] [role=slider]'), 'Delete')
      expect(wrapper.emitted('update:regions')).toHaveLength(n)
    })

    it('are chosen by a click, which also seeks', async () => {
      await make({ regions })
      wrapper.find('[data-region=b]').element.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 260 }))
      expect(last('update:selectedRegion')).toBe('b')
      expect((wrapper.emitted('region-click')![0] as any)[0].id).toBe('b')
      expect(last('seek')).toBe(52)
    })

    it('loop: playing over the end goes back, seeking past it doesn\'t', async () => {
      await make({ regions: [{ id: 'l', start: 10, end: 20, loop: true }], currentTime: 19.9 })
      await wrapper.setProps({ currentTime: 20.05 })
      expect(last('update:currentTime')).toBe(10)
      await wrapper.setProps({ currentTime: 15 })
      await wrapper.setProps({ currentTime: 40 })
      expect(wrapper.emitted('update:currentTime')).toHaveLength(1)
    })
  })

  it('trims with the handles and the keyboard', async () => {
    await make({ trimmable: true })
    await drag(wrapper.find('[data-trim=start]').element, 0, 100)
    expect(last('update:trim')).toEqual({ start: 20, end: 100 })
    await wrapper.setProps({ trim: { start: 20, end: 100 } })
    await key(wrapper.find('[data-trim=end]'), 'ArrowLeft', { shiftKey: true })
    expect(last('update:trim')).toEqual({ start: 20, end: 99 })
    expect(wrapper.findAll('[data-wave-dim]')).toHaveLength(2)
  })

  it('goes to a clicked marker', async () => {
    await make({ markers: [{ time: 42, label: 'Drop' }] })
    const m = wrapper.find('.m3-waveform__marker')
    expect(m.attributes('aria-label')).toBe('Drop, 0:42')
    await m.trigger('click')
    expect(last('seek')).toBe(42)
    expect(last('marker-click').label).toBe('Drop')
  })

  it('shows the time at the mouse', async () => {
    await make({}, { hover: ({ time }: { time: number }) => `at ${time}` })
    pointer(stage(), 'pointermove', 250)
    await nextTick()
    expect(wrapper.find('[data-wave-bubble]').text()).toBe('at 50')
  })

  it('does nothing while disabled', async () => {
    await make({ disabled: true, creatable: true, markers: [{ time: 3 }] })
    await drag(stage(), 100, 200)
    await key(slider(), 'End')
    expect(slider().attributes('tabindex')).toBe('-1')
    expect(wrapper.emitted('update:currentTime')).toBeUndefined()
    expect(wrapper.emitted('update:regions')).toBeUndefined()
  })

  it('hides the ruler, and renders with nothing to show', async () => {
    await make({ ruler: false })
    expect(wrapper.find('[data-wave-ruler]').exists()).toBe(false)
    await wrapper.setProps({ peaks: null, duration: undefined })
    expect(slider().attributes('aria-valuemax')).toBe('0')
    await key(slider(), 'ArrowRight')
    expect(wrapper.emitted('seek')).toBeUndefined()
  })

  it('doesn\'t loop on an inline peaks literal', async () => {
    let renders = 0
    const time = ref(0)
    wrapper = mount(defineComponent(() => () => {
      renders++
      return h(MWaveform, { peaks: [0.1, 0.5], duration: 10, regions: [], currentTime: time.value, 'onUpdate:currentTime': (v: number) => (time.value = v) })
    }), { attachTo: document.body })
    await flushPromises()
    time.value = 3
    await flushPromises()
    expect(renders).toBe(2)
  })

  describe('media', () => {
    it('follows an element and seeks it', async () => {
      const el = document.createElement('audio')
      let at = 0
      Object.defineProperty(el, 'currentTime', { get: () => at, set: (v) => (at = v), configurable: true })
      Object.defineProperty(el, 'duration', { value: 50 })
      await make({ media: el, duration: undefined })
      el.dispatchEvent(new Event('loadedmetadata'))
      await nextTick()
      expect(slider().attributes('aria-valuemax')).toBe('50')
      at = 12
      el.dispatchEvent(new Event('timeupdate'))
      expect(last('update:currentTime')).toBe(12)
      await key(slider(), 'Home')
      expect(at).toBe(0)
      const removed = vi.spyOn(el, 'removeEventListener')
      wrapper.unmount()
      expect(removed).toHaveBeenCalledWith('timeupdate', expect.any(Function))
    })

    it('takes a useMediaPlayer without an element', async () => {
      let player!: ReturnType<typeof useMediaPlayer>
      wrapper = mount(defineComponent(() => {
        player = useMediaPlayer({ duration: 30 })
        player.seek(5)
        return () => h(MWaveform, { peaks, media: player })
      }), { attachTo: document.body })
      await nextTick()
      expect(slider().attributes()).toMatchObject({ 'aria-valuemax': '30', 'aria-valuenow': '5' })
      await key(slider(), 'End')
      expect(player.currentTime.value).toBe(30)
    })
  })

  describe('loading', () => {
    const buffer = (seconds = 4) => ({ duration: seconds, numberOfChannels: 2, getChannelData: () => new Float32Array(seconds * 1000).fill(0.5) }) as unknown as AudioBuffer

    it('draws an AudioBuffer', async () => {
      await make({ peaks: null, duration: undefined, src: buffer() })
      await flushPromises()
      expect(last('ready')).toEqual({ duration: 4, channels: 2 })
      expect(wrapper.vm.getPeaks(10)).toHaveLength(2)
      expect(wrapper.vm.getPeaks(10)[0].max[9]).toBe(0.5)
    })

    it('fetches and decodes a URL', async () => {
      const decode = vi.fn(async () => buffer(8))
      vi.stubGlobal('fetch', vi.fn(async () => new Response(new ArrayBuffer(8))))
      vi.stubGlobal('OfflineAudioContext', class { decodeAudioData = decode })
      await make({ peaks: null, duration: undefined, src: '/a.mp3' })
      expect(wrapper.find('[role=progressbar]').attributes('aria-label')).toBe('Loading audio')
      expect(wrapper.attributes('aria-busy')).toBe('true')
      await vi.waitFor(() => expect(last('ready')).toEqual({ duration: 8, channels: 2 }))
      await nextTick()
      expect(wrapper.find('[role=progressbar]').exists()).toBe(false)
      expect(slider().attributes('aria-valuemax')).toBe('8')
    })

    it('says when it fails, and tries again', async () => {
      const fetched = vi.fn(async () => new Response(null, { status: 404 }))
      vi.stubGlobal('fetch', fetched)
      await make({ peaks: null, duration: undefined, src: '/gone.mp3' })
      await vi.waitFor(() => expect(last('error').message).toContain('404'))
      await nextTick()
      const alert = wrapper.find('[role=alert]')
      expect(alert.text()).toContain("couldn't be loaded")
      await alert.find('button').trigger('click')
      expect(fetched).toHaveBeenCalledTimes(2)
    })

    it('ignores an answer that comes after src changed', async () => {
      const pending: ((b: AudioBuffer) => void)[] = []
      vi.stubGlobal('OfflineAudioContext', class { decodeAudioData = () => new Promise((r) => pending.push(r)) })
      await make({ peaks: null, duration: undefined, src: new Blob(['a']) })
      await vi.waitFor(() => expect(pending).toHaveLength(1))
      await wrapper.setProps({ src: new Blob(['b']) })
      await vi.waitFor(() => expect(pending).toHaveLength(2))
      pending[1]!(buffer(2))
      pending[0]!(buffer(9))
      await flushPromises()
      expect(wrapper.emitted('ready')).toEqual([[{ duration: 2, channels: 2 }]])
    })
  })
})
