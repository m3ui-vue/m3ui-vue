import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MSnackbarHost from '../components/MSnackbarHost.vue'
import MScaffold from '../components/MScaffold.vue'
import { useSnackbarHost } from '../composables/useSnackbarHost'

// SnackbarHost.kt: SnackbarHostState queues snackbars one at a time (a fair Mutex), showSnackbar() suspends until
// the shown one closes and returns ActionPerformed / Dismissed; the host (usable anywhere, not only in a Scaffold)
// dismisses it after its duration (Short 4s, Long 10s, Indefinite never; Indefinite by default with an action).

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const opts = { attachTo: document.body, global: { stubs: { transition: false } } }

describe('MSnackbarHost + useSnackbarHost (SnackbarHost.kt)', () => {
  it('works on its own: shows the M3 snackbar from a shared queue, one at a time, and resolves each', async () => {
    vi.useFakeTimers()
    const state = useSnackbarHost()
    wrapper = mount(MSnackbarHost, { props: { state }, ...opts })
    const results: string[] = []
    state.showSnackbar('First').then((r) => results.push(`1:${r}`))
    state.showSnackbar('Second', { actionLabel: 'Undo' }).then((r) => results.push(`2:${r}`))
    await nextTick()
    expect(state.current?.message).toBe('First')
    const box = wrapper.find('[role="status"]')
    expect(box.classes()).toContain('bg-inverse-surface')
    expect(box.text()).toBe('First')
    // Short: 4s
    vi.advanceTimersByTime(3999)
    await Promise.resolve()
    expect(results).toEqual([])
    vi.advanceTimersByTime(1)
    await Promise.resolve()
    expect(results).toEqual(['1:dismissed'])
    // The next one 100ms later; with an action it waits (Indefinite)
    vi.advanceTimersByTime(100)
    await nextTick()
    expect(state.current?.message).toBe('Second')
    vi.advanceTimersByTime(60000)
    await Promise.resolve()
    expect(results).toHaveLength(1)
    const action = wrapper.findAll('button').find((b) => b.text() === 'Undo')!
    await action.trigger('click')
    await Promise.resolve()
    expect(results).toEqual(['1:dismissed', '2:action'])
    expect(wrapper.emitted('close')).toEqual([['dismissed'], ['action']])
  })

  it('without a state it has its own queue, through a template ref', async () => {
    wrapper = mount(MSnackbarHost, opts)
    const vm = wrapper.vm as unknown as { showSnackbar: (m: string, o?: object) => Promise<string>; dismissSnackbar: () => void }
    const r = vm.showSnackbar('Saved', { withDismissAction: true })
    await nextTick()
    expect(wrapper.find('[role="status"]').text()).toContain('Saved')
    vm.dismissSnackbar()
    await expect(r).resolves.toBe('dismissed')
  })

  it('MScaffold shows the snackbars of a state passed in, and still emits how they closed', async () => {
    const state = useSnackbarHost()
    wrapper = mount(MScaffold, { props: { snackbarHostState: state }, slots: { default: () => h('p', 'Body') }, ...opts })
    const r = state.showSnackbar('Archived', { actionLabel: 'Undo' })
    await nextTick()
    expect(wrapper.find('.m3-scaffold-snackbar-host [role="status"]').text()).toContain('Archived')
    state.performAction()
    await expect(r).resolves.toBe('action')
    expect(wrapper.emitted('snackbar')).toEqual([['action']])
  })

  it('a state made in a component dismisses what is left when that component unmounts', async () => {
    let state!: ReturnType<typeof useSnackbarHost>
    wrapper = mount({ setup() { state = useSnackbarHost(); return () => h(MSnackbarHost, { state }) } }, opts)
    const a = state.showSnackbar('A')
    const b = state.showSnackbar('B')
    wrapper.unmount()
    wrapper = undefined
    await expect(a).resolves.toBe('dismissed')
    await expect(b).resolves.toBe('dismissed')
  })
})
