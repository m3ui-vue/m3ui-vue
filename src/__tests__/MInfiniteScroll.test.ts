import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MInfiniteScroll from '../components/MInfiniteScroll.vue'

// A fake IntersectionObserver: like the real one, it reports the target's current state when it starts observing,
// and afterwards only when that state changes
let visible = false
const observers = new Set<FakeIO>()
class FakeIO {
  cb: IntersectionObserverCallback
  targets: Element[] = []
  last?: boolean
  constructor(cb: IntersectionObserverCallback) { this.cb = cb; observers.add(this) }
  observe(el: Element) { this.targets.push(el); this.report(true) }
  disconnect() { this.targets = []; observers.delete(this) }
  unobserve() {}
  takeRecords() { return [] }
  report(force = false) {
    if (!this.targets.length || (!force && this.last === visible)) return
    this.last = visible
    this.cb([{ isIntersecting: visible, target: this.targets[0]! } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
}
const setVisible = (v: boolean) => { visible = v; observers.forEach((o) => o.report()) }

let wrapper: VueWrapper | undefined
beforeEach(() => {
  visible = false
  vi.stubGlobal('IntersectionObserver', FakeIO)
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.unstubAllGlobals()
})

describe('MInfiniteScroll', () => {
  it('loads when the sentinel comes into view, not while loading or ended', async () => {
    wrapper = mount(MInfiniteScroll)
    expect(wrapper.emitted('load')).toBeUndefined()
    setVisible(true)
    expect(wrapper.emitted('load')).toHaveLength(1)
    await wrapper.setProps({ ended: true })
    expect(wrapper.text()).toContain('No more items')
    setVisible(false)
    setVisible(true)
    expect(wrapper.emitted('load')).toHaveLength(1)
  })

  it('loads again when a load ends with the sentinel still in view (a page too short to fill the list)', async () => {
    wrapper = mount(MInfiniteScroll, { props: { loading: false } })
    setVisible(true)
    expect(wrapper.emitted('load')).toHaveLength(1)
    await wrapper.setProps({ loading: true })
    expect(wrapper.text()).toContain('Loading')
    // The new items didn't push the sentinel out of view
    await wrapper.setProps({ loading: false })
    await nextTick()
    expect(wrapper.emitted('load')).toHaveLength(2)
  })

  it('does not observe while disabled', async () => {
    visible = true
    wrapper = mount(MInfiniteScroll, { props: { disabled: true } })
    expect(wrapper.emitted('load')).toBeUndefined()
    await wrapper.setProps({ disabled: false })
    expect(wrapper.emitted('load')).toHaveLength(1)
  })
})
