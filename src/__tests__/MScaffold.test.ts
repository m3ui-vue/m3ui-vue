import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MScaffold from '../components/MScaffold.vue'

// Scaffold.kt (ScaffoldLayout): the snackbar goes on top of the FAB (snackbarOffsetFromBottom = snackbarHeight +
// (fabOffsetFromBottom ?: bottomBarHeight ?: bottomInset)), and the FAB never moves for it.

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

// happy-dom has no layout: the bar is 80px, the FAB 56px, the snackbar 48px
function mockHeights() {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.querySelector(':scope > nav')) return 80
    if (this.querySelector(':scope > .fab')) return 56
    if (this.classList.contains('m3-snackbar-host-item')) return 48
    return 0
  })
}

async function setup(props: Record<string, unknown> = {}, opts: { bar?: boolean; fab?: boolean } = { bar: true, fab: true }) {
  mockHeights()
  wrapper = mount(MScaffold, {
    props,
    slots: {
      ...(opts.bar ? { bottomBar: () => h('nav', 'Bar') } : {}),
      ...(opts.fab ? { fab: () => h('button', { class: 'fab' }, '+') } : {}),
    },
    attachTo: document.body,
    global: { stubs: { transition: false } },
  })
  await nextTick()
  await nextTick()
  const vm = wrapper.vm as unknown as { showSnackbar: (m: string) => Promise<string> }
  vm.showSnackbar('Archived')
  await nextTick()
  await nextTick()
  // The host is the snackbar's parent (found that way so the test also runs against older markup)
  const host = wrapper.find('.m3-snackbar-host-item').element.parentElement as HTMLElement
  const fab = wrapper.find('.fab').exists() ? wrapper.find('.fab').element.parentElement as HTMLElement : null
  return { host, fab }
}

describe('MScaffold snackbar placement (Scaffold.kt)', () => {
  it('stacks the snackbar on top of the FAB, and the FAB stays put', async () => {
    const { host, fab } = await setup()
    expect(fab!.style.bottom).toBe('96px')
    expect(fab!.style.transform).toBe('translateY(0px)')
    // bottom bar 80 + FabSpacing 16 + FAB 56
    expect(host.style.bottom).toBe('152px')
  })

  it('end-overlay: the FAB stays over the bar and the snackbar never goes below the bar', async () => {
    const { host, fab } = await setup({ fabPosition: 'end-overlay' })
    expect(fab!.style.transform).toBe('translateY(0px)')
    expect(host.style.bottom).toContain('80px')
    expect(host.style.bottom).toContain('72px')
  })

  it('without a FAB it sits on the bottom bar', async () => {
    const { host } = await setup({}, { bar: true, fab: false })
    expect(host.style.bottom).toBe('80px')
  })

  it('without a bottom bar the FAB and the snackbar keep clear of the gesture bar (safe area)', async () => {
    const { host, fab } = await setup({}, { bar: false, fab: true })
    expect(fab!.style.bottom).toContain('var(--m3-safe-bottom)')
    expect(host.style.bottom).toContain('var(--m3-safe-bottom)')
    expect(host.style.bottom).toContain('72px')
  })

  it('without a bottom bar or FAB the snackbar still clears the gesture bar; safe-area false turns it off', async () => {
    const on = await setup({}, { bar: false, fab: false })
    expect(on.host.style.bottom).toContain('var(--m3-safe-bottom)')
    wrapper!.unmount()
    const off = await setup({ safeArea: false }, { bar: false, fab: false })
    expect(off.host.style.bottom).toBe('0px')
  })

  it('pads the content by the safe areas the bars do not handle (contentWindowInsets)', async () => {
    await setup({}, { bar: true, fab: false })
    const content = document.querySelector<HTMLElement>('.m3-scaffold .overflow-y-auto')!
    expect(content.style.paddingTop).toBe('var(--m3-safe-top)')
    expect(content.style.paddingBottom).toBe('')
    expect(content.style.paddingInlineStart).toBe('var(--m3-safe-start)')
    wrapper!.unmount()
    await setup({ safeArea: false }, { bar: false, fab: false })
    expect(document.querySelector<HTMLElement>('.m3-scaffold .overflow-y-auto')!.style.paddingTop).toBe('')
  })

  it('snackbar-placement="above-bar" keeps the Gmail way: just above the bar, the FAB moves up', async () => {
    const { host, fab } = await setup({ snackbarPlacement: 'above-bar' })
    expect(host.style.bottom).toBe('80px')
    // 80 + 12 + 48 + 16 = 156 for the FAB's bottom, from 96
    expect(fab!.style.transform).toBe('translateY(-60px)')
  })
})
