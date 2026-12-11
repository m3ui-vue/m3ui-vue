import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MScaffold from '../components/MScaffold.vue'
import { useToast } from '../composables/useToast'
import { useNotification } from '../composables/useNotification'

type Scaffold = {
  showSnackbar: (m: string, o?: object) => Promise<string>
  dismissSnackbar: () => void
}

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
})

const mountScaffold = (slots: Record<string, unknown> = {}) =>
  mount(MScaffold, { slots, attachTo: document.body, global: { stubs: { transition: false } } })

describe('MScaffold snackbar (Snackbar.kt / SnackbarHost.kt)', () => {
  it('actionOnNewLine puts the action and close button on their own line, at the end', async () => {
    wrapper = mountScaffold()
    ;(wrapper.vm as unknown as Scaffold).showSnackbar('A long message', { actionLabel: 'Retry', withDismissAction: true, actionOnNewLine: true })
    await nextTick()
    const box = wrapper.find('[role="status"]')
    expect(box.classes()).toContain('flex-col')
    const action = wrapper.findAll('button').find((b) => b.text() === 'Retry')!
    const row = action.element.parentElement!
    expect(row.classList.contains('self-end')).toBe(true)
    expect(row.querySelectorAll('button')).toHaveLength(2)
    // NewLineButtonSnackbar: 4dp under the buttons
    expect(row.classList.contains('pb-1')).toBe(true)
  })

  it('keeps one row by default, with no end padding beside the close button but 8dp without it', async () => {
    wrapper = mountScaffold()
    const s = wrapper.vm as unknown as Scaffold
    s.showSnackbar('Saved', { actionLabel: 'Undo', withDismissAction: true })
    await nextTick()
    let box = wrapper.find('[role="status"]')
    expect(box.classes()).not.toContain('flex-col')
    // The close MIconButton's own 48px box (its minimum-interactive margin) spaces it from the edge
    expect(box.classes()).not.toContain('pe-1')
    expect(box.classes()).not.toContain('pe-2')
    s.dismissSnackbar()
    await new Promise((r) => setTimeout(r, 150))
    s.showSnackbar('Saved')
    await nextTick()
    box = wrapper.findAll('[role="status"]').at(-1)!
    expect(box.classes()).toContain('pe-2')
  })

  it('animates in from 80% scale and fades, and scales back down while it fades out (FadeInFadeOutWithScale)', async () => {
    wrapper = mountScaffold()
    const s = wrapper.vm as unknown as Scaffold
    s.showSnackbar('Saved')
    await nextTick()
    const el = wrapper.find('.m3-snackbar-host-item').element as HTMLElement
    const frames = el.getAnimations().map((a) => (a.effect as KeyframeEffect).getKeyframes())
    expect(frames.some((k) => k[0]!.transform === 'scale(0.8)' && k.at(-1)!.transform === 'scale(1)')).toBe(true)
    expect(frames.some((k) => Number(k[0]!.opacity) === 0 && Number(k.at(-1)!.opacity) === 1)).toBe(true)
    el.getAnimations().forEach((a) => a.finish())
    await nextTick()
    s.dismissSnackbar()
    await nextTick()
    const out = el.getAnimations().filter((a) => a.playState === 'running').map((a) => (a.effect as KeyframeEffect).getKeyframes())
    expect(out.some((k) => k[0]!.transform === 'scale(1)' && k.at(-1)!.transform === 'scale(0.8)')).toBe(true)
    // Stays mounted until the fade out ends
    expect(el.isConnected).toBe(true)
    el.getAnimations().forEach((a) => a.finish())
    await new Promise((r) => setTimeout(r, 0))
    await nextTick()
    expect(el.isConnected).toBe(false)
  })

  it('#snackbar slot draws a custom snackbar with the data and its callbacks', async () => {
    let seen: Record<string, unknown> | undefined
    wrapper = mountScaffold({
      snackbar: (p: { data: Record<string, unknown>; performAction: () => void; dismiss: () => void }) => {
        seen = p.data
        return h('button', { class: 'custom', onClick: p.performAction }, String(p.data.message))
      },
    })
    const r = (wrapper.vm as unknown as Scaffold).showSnackbar('Sent', { actionLabel: 'View', duration: 'long' })
    await nextTick()
    expect(seen).toEqual({ message: 'Sent', actionLabel: 'View', duration: 'long' })
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    await wrapper.find('.custom').trigger('click')
    await expect(r).resolves.toBe('action')
  })

  it('holds its timeout while hovered or focused, then finishes the rest', async () => {
    vi.useFakeTimers()
    wrapper = mountScaffold()
    let result = ''
    ;(wrapper.vm as unknown as Scaffold).showSnackbar('Saved').then((r) => (result = r))
    await nextTick()
    const el = wrapper.find('.m3-snackbar-host-item')
    vi.advanceTimersByTime(3000)
    await el.trigger('mouseenter')
    vi.advanceTimersByTime(10000)
    await Promise.resolve()
    expect(result).toBe('')
    await el.trigger('mouseleave')
    vi.advanceTimersByTime(999)
    await Promise.resolve()
    expect(result).toBe('')
    vi.advanceTimersByTime(2)
    await Promise.resolve()
    expect(result).toBe('dismissed')
  })
})

describe('toast and notification hosts hold their timeouts while hovered', () => {
  it('useToast', async () => {
    vi.useFakeTimers()
    const t = useToast()
    for (const x of [...t.toasts.value]) t.dismiss(x.id)
    t.info('Copied', { duration: 1000 })
    await nextTick(); await nextTick()
    const region = document.querySelector('#m3-toast-host [aria-live]')!
    region.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(5000)
    expect(t.toasts.value.map((x) => x.message)).toEqual(['Copied'])
    expect(t.paused.value).toBe(true)
    region.dispatchEvent(new MouseEvent('mouseleave'))
    vi.advanceTimersByTime(1001)
    expect(t.toasts.value).toEqual([])
  })

  it('useToast lets go when the hovered stack empties (no mouseleave comes)', async () => {
    vi.useFakeTimers()
    const t = useToast()
    const id = t.info('One', { duration: 1000 })
    await nextTick(); await nextTick()
    document.querySelector('#m3-toast-host [aria-live]')!.dispatchEvent(new MouseEvent('mouseenter'))
    t.dismiss(id)
    await nextTick(); await nextTick()
    t.info('Two', { duration: 1000 })
    vi.advanceTimersByTime(1001)
    expect(t.toasts.value).toEqual([])
  })

  it('useNotification', async () => {
    vi.useFakeTimers()
    const n = useNotification()
    for (const x of [...n.notifications.value]) n.dismiss(x.id)
    n.info('New message', { duration: 1000 })
    await nextTick(); await nextTick()
    const region = document.querySelector('#m3-notification-host [aria-live]')!
    region.dispatchEvent(new FocusEvent('focusin'))
    vi.advanceTimersByTime(5000)
    expect(n.notifications.value.map((x) => x.message)).toEqual(['New message'])
    region.dispatchEvent(new FocusEvent('focusout'))
    vi.advanceTimersByTime(1001)
    expect(n.notifications.value).toEqual([])
  })
})
