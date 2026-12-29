import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MKeyframeTimeline from '../components/MKeyframeTimeline.vue'
import type { TimelineTrack } from '../composables/keyframes'

// 200px of headers + 14px each side + 1000px for 10 seconds: 100px per second, 0 at x = 214
const W = 1228
const X = (s: number) => 214 + s * 100
// Under the 32px ruler, rows of 40px
const Y = (row: number) => 32 + row * 40 + 20
let wrapper: VueWrapper<any>
let width = W

const tracks = (): TimelineTrack[] => [
  { id: 'g', label: 'Card', children: [
    { id: 'x', label: 'X', keyframes: [{ id: 'a', time: 1, value: 0, easing: 'ease' }, { id: 'b', time: 3, value: 100 }, { id: 'c', time: 6, value: 50 }] },
    { id: 'o', label: 'Opacity', locked: true, keyframes: [{ id: 'l', time: 2, value: 1 }] },
  ] },
  { id: 'v', label: 'Video', clips: [{ id: 'v1', start: 0, duration: 2, label: 'Intro' }, { id: 'v2', start: 4, duration: 3 }] },
  { id: 'w', label: 'Overlay', clips: [] },
]

beforeEach(() => {
  width = W
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, top: 0, right: width, bottom: 400, width, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect)
})
afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

async function make(props: Record<string, unknown> = {}, slots = {}) {
  wrapper = mount(MKeyframeTimeline as any, { props: { tracks: tracks(), duration: 10, ...props }, slots, attachTo: document.body })
  await nextTick()
  return wrapper
}
const item = (id: string) => wrapper.find(`[data-kf-item="${id}"]`)
const pointer = (target: EventTarget, type: string, x: number, y = 0, init: PointerEventInit = {}) =>
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, pointerType: 'mouse', clientX: x, clientY: y, ...init }))
async function drag(el: Element, from: [number, number], to: [number, number], init: PointerEventInit = {}, release = true) {
  pointer(el, 'pointerdown', ...from, init)
  pointer(window, 'pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, init)
  pointer(window, 'pointermove', ...to, init)
  if (release) pointer(window, 'pointerup', ...to, init)
  await nextTick()
}
const last = (e: string) => wrapper.emitted(e)?.at(-1)?.[0] as any
const find = (id: string, list: TimelineTrack[] = last('update:tracks')): any => {
  for (const t of list) {
    const hit = t.keyframes?.find((k) => k.id === id) ?? t.clips?.find((c) => c.id === id) ?? (t.children && find(id, t.children))
    if (hit) return hit
  }
}
const key = async (w: { trigger: any }, k: string, more = {}) => { await w.trigger('keydown', { key: k, ...more }); await nextTick() }
const playhead = () => wrapper.find('[data-kf-playhead]')

describe('MKeyframeTimeline', () => {
  it('shows tracks, groups and items with names', async () => {
    await make()
    expect(wrapper.attributes('aria-label')).toBe('Animation timeline')
    expect(wrapper.findAll('[data-kf-row]').map((r) => r.attributes('data-kf-row'))).toEqual(['g', 'x', 'o', 'v', 'w'])
    expect(item('b').attributes('aria-label')).toBe('X, keyframe at 0:03.00, value 100')
    expect(item('v1').attributes('aria-label')).toBe('Intro, clip from 0:00.00 to 0:02.00')
    expect(item('l').attributes('aria-disabled')).toBe('true')
    expect(item('b').attributes('style')).toContain('left: 314px')
    // One tab stop among the items
    expect(wrapper.findAll('[data-kf-item][tabindex="0"]')).toHaveLength(1)
  })

  it('folds, locks and hides from the headers', async () => {
    await make()
    await wrapper.find('[aria-label="Collapse Card"]').trigger('click')
    expect(wrapper.findAll('[data-kf-row]')).toHaveLength(3)
    expect(last('track-change')).toEqual({ track: 'g', patch: { collapsed: true } })
    await wrapper.find('[aria-label="Lock Video"]').trigger('click')
    expect(last('update:tracks')[1].locked).toBe(true)
    await wrapper.find('[aria-label="Hide Video"]').trigger('click')
    expect(last('update:tracks')[1].hidden).toBe(true)
  })

  describe('moving', () => {
    it('moves the selection together, snapping, and leaves the given tracks alone', async () => {
      const given = tracks()
      const copy = JSON.parse(JSON.stringify(given))
      await make({ tracks: given, selection: ['a', 'b'] })
      // To 3.05 less 0.05: b would land at 5.05… nothing near; a at 3.05, next to nothing either
      await drag(item('b').element, [X(3), Y(1)], [X(4.03), Y(1)])
      // b goes to 4 (the clip's start), a with it
      expect(find('b').time).toBe(4)
      expect(find('a').time).toBe(2)
      expect(last('move')).toEqual([
        { id: 'a', kind: 'keyframe', from: { track: 'x', time: 1 }, to: { track: 'x', time: 2 } },
        { id: 'b', kind: 'keyframe', from: { track: 'x', time: 3 }, to: { track: 'x', time: 4 } },
      ])
      expect(wrapper.emitted('update:tracks')).toHaveLength(1)
      expect(given).toEqual(copy)
    })

    it('doesn\'t snap when it\'s off or with Ctrl', async () => {
      await make({ snap: false })
      await drag(item('b').element, [X(3), Y(1)], [X(4.03), Y(1)])
      expect(find('b').time).toBe(4.03)
      wrapper.unmount()
      await make()
      await drag(item('b').element, [X(3), Y(1)], [X(4.03), Y(1)], { ctrlKey: true })
      expect(find('b').time).toBe(4.03)
    })

    it('lands on whole frames with fps', async () => {
      await make({ fps: 24, snap: false })
      await drag(item('b').element, [X(3), Y(1)], [X(3.53), Y(1)])
      expect(find('b').time * 24).toBeCloseTo(85, 3)
    })

    it('stops at both ends', async () => {
      await make({ selection: ['a', 'c'] })
      await drag(item('a').element, [X(1), Y(1)], [X(9), Y(1)])
      expect([find('a').time, find('c').time]).toEqual([5, 10])
    })

    it('takes a clip to another track that has clips, but not to a keyframe one', async () => {
      await make()
      await drag(item('v2').element, [X(5), Y(3)], [X(5.5), Y(4)])
      expect(last('update:tracks')[2].clips).toEqual([{ id: 'v2', start: 4.5, duration: 3 }])
      expect(last('move')[0].to).toEqual({ track: 'w', time: 4.5 })
      await drag(item('v1').element, [X(1), Y(3)], [X(1.5), Y(1)])
      expect(find('v1').start).toBe(0.5)
      expect(last('move')[0].to.track).toBe('v')
    })

    it('copies with Alt', async () => {
      let n = 0
      await make({ createId: () => `n${n++}` })
      await drag(item('b').element, [X(3), Y(1)], [X(8), Y(1)], { altKey: true })
      expect(find('b').time).toBe(3)
      expect(find('n0')).toEqual({ id: 'n0', time: 8, value: 100 })
      expect(last('add')[0]).toMatchObject({ track: 'x', keyframes: [{ id: 'n0' }] })
      expect(last('update:selection')).toEqual(['n0'])
      expect(wrapper.emitted('move')).toBeUndefined()
    })

    it('is undone by Escape, also with live', async () => {
      await make({ live: true })
      await drag(item('b').element, [X(3), Y(1)], [X(5), Y(1)], {}, false)
      expect(find('b').time).toBe(5)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(find('b').time).toBe(3)
      expect(wrapper.emitted('move')).toBeUndefined()
      pointer(window, 'pointerup', X(5))
      expect(wrapper.emitted('move')).toBeUndefined()
    })

    it('doesn\'t happen to locked items, nor in readonly', async () => {
      await make()
      await drag(item('l').element, [X(2), Y(2)], [X(5), Y(2)])
      await wrapper.setProps({ readonly: true })
      await drag(item('b').element, [X(3), Y(1)], [X(5), Y(1)])
      expect(wrapper.emitted('update:tracks')).toBeUndefined()
    })

    it('waits for a held finger, so a swipe scrolls', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      await make()
      const touch = { pointerType: 'touch' }
      await drag(item('b').element, [X(3), Y(1)], [X(5), Y(1)], touch)
      expect(wrapper.emitted('update:tracks')).toBeUndefined()
      expect(wrapper.emitted('update:selection')).toBeUndefined()
      pointer(item('b').element, 'pointerdown', X(3), Y(1), touch)
      vi.advanceTimersByTime(400)
      pointer(window, 'pointermove', X(5), Y(1), touch)
      pointer(window, 'pointerup', X(5), Y(1), touch)
      expect(find('b').time).toBe(5)
    })
  })

  it('resizes clips by their edges, never under the minimum', async () => {
    await make({ minClip: 0.5 })
    await drag(item('v2').find('[data-kf-edge=start]').element, [X(4), Y(3)], [X(5), Y(3)])
    expect(last('resize')).toEqual({ id: 'v2', track: 'v', start: 5, duration: 2 })
    await drag(item('v1').find('[data-kf-edge=end]').element, [X(2), Y(3)], [X(-3), Y(3)])
    expect(find('v1')).toMatchObject({ start: 0, duration: 0.5 })
  })

  describe('selecting', () => {
    it('replaces, adds with Shift and toggles with Ctrl', async () => {
      await make()
      const click = async (id: string, init = {}) => {
        pointer(item(id).element, 'pointerdown', X(1), Y(1), init)
        pointer(window, 'pointerup', X(1), Y(1), init)
        await item(id).trigger('click', init)
      }
      await click('a')
      expect(last('update:selection')).toEqual(['a'])
      await click('b', { shiftKey: true })
      expect(last('update:selection')).toEqual(['a', 'b'])
      await click('a', { ctrlKey: true })
      expect(last('update:selection')).toEqual(['b'])
      expect(last('update:activeTrack')).toBe('x')
      expect(item('b').attributes('aria-selected')).toBe('true')
    })

    it('with a rectangle over empty space, leaving out locked tracks', async () => {
      await make()
      const lane = wrapper.findAll('[data-kf-lane]')[1]!.element
      await drag(lane, [X(0.5), Y(1) - 10], [X(4.5), Y(3)])
      expect([...last('update:selection')].sort()).toEqual(['a', 'b', 'v1', 'v2'])
      pointer(lane, 'pointerdown', X(8), Y(1))
      pointer(window, 'pointerup', X(8), Y(1))
      expect(last('update:selection')).toEqual([])
      // The marquee swallows the click after it until the next task: not one of the next test's
      await new Promise((r) => setTimeout(r))
    })
  })

  describe('keyboard', () => {
    it('goes between items, and selects', async () => {
      await make()
      await key(item('a'), 'ArrowRight')
      expect(document.activeElement).toBe(item('b').element)
      await key(item('b'), 'ArrowDown')
      expect(document.activeElement).toBe(item('l').element)
      await key(item('l'), 'ArrowDown')
      expect(document.activeElement).toBe(item('v1').element)
      await key(item('v1'), ' ')
      expect(last('update:selection')).toEqual(['v1'])
      await key(item('v1'), 'ArrowRight', { shiftKey: true })
      expect(last('update:selection')).toEqual(['v1', 'v2'])
      await key(item('v2'), 'Escape')
      expect(last('update:selection')).toEqual([])
      await key(item('v2'), 'Enter')
      expect(last('open')).toMatchObject({ kind: 'clip', item: { id: 'v2' }, track: { id: 'v' } })
    })

    it('moves with Alt, resizes with brackets, and keeps the focus', async () => {
      await make({ fps: 10 })
      await key(item('b'), 'ArrowRight', { altKey: true })
      await nextTick()
      expect(find('b').time).toBe(3.1)
      expect(document.activeElement).toBe(item('b').element)
      await key(item('b'), 'ArrowLeft', { altKey: true, shiftKey: true })
      expect(find('b').time).toBe(2.1)
      expect(wrapper.find('[aria-live]').text()).toBe('Moved to 0:02:01')
      await key(item('v1'), ' ')
      await wrapper.find('[data-kf-item=v1]').trigger('click')
      await key(item('v1'), ']')
      expect(find('v1').duration).toBe(2.1)
      await key(item('v1'), 'ArrowDown', { altKey: true })
      expect(last('update:tracks')[2].clips[0].id).toBe('v1')
      expect(document.activeElement).toBe(item('v1').element)
    })

    it('copies, pastes at the playhead, duplicates, cuts and deletes', async () => {
      let n = 0
      await make({ selection: ['a', 'b'], currentTime: 5, createId: () => `n${n++}` })
      const at = item('a')
      await key(at, 'c', { ctrlKey: true })
      await key(at, 'v', { ctrlKey: true })
      expect(find('n0')).toMatchObject({ time: 5, value: 0, easing: 'ease' })
      expect(find('n1').time).toBe(7)
      expect(last('update:selection')).toEqual(['n0', 'n1'])
      await key(at, 'd', { ctrlKey: true })
      expect([find('n2').time, find('n3').time]).toEqual([7, 9])
      await key(at, 'Delete')
      expect(find('n2')).toBeUndefined()
      expect(last('remove')).toEqual(['n2', 'n3'])
      expect(wrapper.find('[aria-live]').text()).toBe('2 items deleted')
      await key(item('a'), 'a', { ctrlKey: true })
      expect(last('update:selection')).not.toContain('l')
      await key(item('a'), 'x', { ctrlKey: true })
      expect(last('update:tracks')[1].clips).toEqual([])
    })

    it('pastes one track\'s items into the active one, if it takes them', async () => {
      await make({ selection: ['v1'], currentTime: 9.5, activeTrack: 'w', createId: () => 'n' })
      await key(item('v1'), 'c', { ctrlKey: true })
      await key(item('v1'), 'v', { ctrlKey: true })
      // Back enough to fit before the end
      expect(last('update:tracks')[2].clips).toEqual([{ id: 'n', start: 8, duration: 2, label: 'Intro' }])
    })
  })

  it('adds keyframes on the curve: K, double click, and not twice at one time', async () => {
    await make({ activeTrack: 'x', currentTime: 4.5, createId: () => 'n' })
    await key(playhead(), 'k')
    expect(find('n')).toEqual({ id: 'n', time: 4.5, value: 75 })
    expect(last('add')).toEqual([{ track: 'x', keyframes: [{ id: 'n', time: 4.5, value: 75 }], clips: [] }])
    await key(playhead(), 'k')
    expect(wrapper.emitted('add')).toHaveLength(1)
    await wrapper.findAll('[data-kf-lane]')[1]!.trigger('dblclick', { clientX: X(8) })
    expect(last('add')[0].keyframes[0]).toMatchObject({ time: 8, value: 50 })
    // Neither the locked track nor one of clips
    await wrapper.findAll('[data-kf-lane]')[2]!.trigger('dblclick', { clientX: X(8) })
    await wrapper.findAll('[data-kf-lane]')[3]!.trigger('dblclick', { clientX: X(8) })
    expect(wrapper.emitted('add')).toHaveLength(2)
  })

  it('sets the easing of the selected keyframes', async () => {
    await make({ selection: ['a', 'v1'] })
    await wrapper.find('button[aria-label=Easing]').trigger('click')
    await nextTick()
    const options = [...document.querySelectorAll<HTMLElement>('[role^=menuitem]')]
    expect(options).toHaveLength(6)
    options.find((o) => o.textContent!.includes('Hold'))!.click()
    await nextTick()
    expect(last('easing')).toEqual({ ids: ['a'], easing: 'hold' })
    expect(find('a').easing).toBe('hold')
  })

  describe('playhead', () => {
    it('is a slider that steps by frames', async () => {
      await make({ fps: 25, currentTime: 1 })
      expect(playhead().attributes()).toMatchObject({ role: 'slider', 'aria-valuenow': '1', 'aria-valuetext': '0:01:00' })
      await key(playhead(), 'ArrowRight')
      expect(last('update:currentTime')).toBe(1.04)
      await key(playhead(), 'End')
      expect(last('seek')).toBe(10)
    })

    it('is dragged on the ruler, snapping to keyframes; Escape brings it back', async () => {
      await make({ currentTime: 2 })
      const ruler = wrapper.find('[data-kf-ruler]').element
      await drag(ruler, [X(0), 5], [X(3.04), 5])
      expect(last('seek')).toBe(3)
      await drag(ruler, [X(5), 5], [X(8), 5], {}, false)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(last('update:currentTime')).toBe(3)
    })

    it('goes to the previous and next keyframe', async () => {
      await make({ currentTime: 3 })
      await wrapper.find('[aria-label="Next keyframe"]').trigger('click')
      expect(last('seek')).toBe(6)
      await wrapper.find('[aria-label="Next keyframe"]').trigger('click')
      expect(wrapper.emitted('seek')).toHaveLength(1)
      await wrapper.find('[aria-label="Previous keyframe"]').trigger('click')
      expect(last('seek')).toBe(3)
    })
  })

  describe('playing', () => {
    // Frames 100ms apart
    let frame: FrameRequestCallback | null = null
    let clock = 0
    const run = (ms: number) => { for (let i = 0; i < ms / 100; i++) { clock += 100; const f = frame; frame = null; f?.(clock) } }
    beforeEach(() => {
      clock = 0
      frame = null
      vi.spyOn(performance, 'now').mockImplementation(() => clock)
      vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { frame = f; return 1 })
      vi.stubGlobal('cancelAnimationFrame', () => { frame = null })
    })
    afterEach(() => { vi.unstubAllGlobals() })

    it('moves the time, stops at the end, and starts over from there', async () => {
      await make({ playing: true, currentTime: 9.5 })
      run(300)
      expect(last('update:currentTime')).toBeCloseTo(9.8)
      run(500)
      expect(last('update:currentTime')).toBe(10)
      expect(last('update:playing')).toBe(false)
      expect(wrapper.emitted('ended')).toHaveLength(1)
      await nextTick()
      await wrapper.find('[aria-label=Play]').trigger('click')
      expect(last('update:currentTime')).toBe(0)
    })

    it('repeats the loop range', async () => {
      await make({ playing: true, currentTime: 2.9, loop: true, loopRange: { start: 2, end: 3 } })
      run(300)
      expect(last('update:currentTime')).toBeCloseTo(2.2)
      expect(wrapper.emitted('ended')).toBeUndefined()
    })

    it('leaves the time to someone else with advance off', async () => {
      await make({ playing: true, advance: false })
      expect(frame).toBeNull()
      expect(wrapper.find('[aria-label=Pause]').exists()).toBe(true)
    })

    it('doesn\'t render the tracks again as the time goes', async () => {
      const clip = vi.fn(() => 'clip')
      const list = tracks()
      wrapper = mount(MKeyframeTimeline as any, { props: { tracks: list, duration: 10 }, slots: { clip }, attachTo: document.body })
      await nextTick()
      const before = clip.mock.calls.length
      await key(playhead(), 'ArrowRight')
      await key(playhead(), 'ArrowRight')
      expect(clip.mock.calls.length).toBe(before)
    })
  })

  it('switches loop and snapping from the toolbar', async () => {
    await make()
    await wrapper.find('[aria-label=Loop]').trigger('click')
    expect(last('update:loop')).toBe(true)
    await wrapper.find('[aria-label=Snapping]').trigger('click')
    expect(last('update:snap')).toBe(false)
    await key(wrapper.find('[data-kf-scroller]'), 'End')
    expect(last('seek')).toBe(10)
  })

  it('sets the loop range with its handles', async () => {
    await make({ loop: true })
    await drag(wrapper.find('[data-kf-loop-edge=start]').element, [X(0), 5], [X(3), 5])
    expect(last('update:loopRange')).toEqual({ start: 3, end: 10 })
    await key(wrapper.find('[data-kf-loop-edge=end]'), 'ArrowLeft', { shiftKey: true })
    expect(last('update:loopRange')).toEqual({ start: 3, end: 9 })
    await wrapper.setProps({ loop: false })
  })

  it('is empty without tracks, and renders only what\'s in view of a huge one', async () => {
    await make({ tracks: [] })
    expect(wrapper.text()).toContain('No tracks')
    await key(playhead(), 'a', { ctrlKey: true })
    wrapper.unmount()
    const keyframes = Array.from({ length: 5000 }, (_, i) => ({ id: i, time: i, value: i }))
    await make({ tracks: [{ id: 't', label: 'T', keyframes }], duration: 5000, zoom: 100 })
    const n = wrapper.findAll('[data-kf-item]').length
    expect(n).toBeGreaterThan(50)
    expect(n).toBeLessThan(200)
  })

  it('narrows the headers in a small space', async () => {
    width = 360
    await make()
    expect(wrapper.find('[data-kf-header]').attributes('style')).toContain('width: 120px')
    expect(wrapper.find('[data-kf-row]').attributes('style')).toContain('height: 56px')
  })

  it('does nothing while disabled', async () => {
    await make({ disabled: true, selection: ['a'] })
    await drag(item('b').element, [X(3), Y(1)], [X(5), Y(1)])
    await key(item('a'), 'Delete')
    await key(playhead(), 'End')
    expect(wrapper.emitted('update:tracks')).toBeUndefined()
    expect(wrapper.emitted('update:currentTime')).toBeUndefined()
    expect(wrapper.findAll('[tabindex="0"]')).toHaveLength(0)
  })

  it('draws headers, clips and keyframes your way', async () => {
    await make({}, {
      header: ({ track, toggle }: any) => h('button', { class: 'mine', onClick: () => toggle('muted') }, track.label),
      clip: ({ clip, width: w }: any) => `${clip.id}:${Math.round(w)}`,
      keyframe: ({ keyframe }: any) => String(keyframe.value),
    })
    expect(item('v2').text()).toBe('v2:300')
    expect(item('b').text()).toBe('100')
    await wrapper.findAll('.mine')[3]!.trigger('click')
    expect(last('update:tracks')[1].muted).toBe(true)
  })
})
