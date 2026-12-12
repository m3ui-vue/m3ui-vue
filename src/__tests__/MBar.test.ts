import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import MBar from '../components/MBar.vue'

const labels = (w: ReturnType<typeof mount>) => w.findAll('button').map((b) => b.attributes('aria-label'))

describe('MBar', () => {
  it('is a 36px bar with the title and the three window controls', () => {
    const w = mount(MBar, { props: { title: 'My app' } })
    const el = w.element as HTMLElement
    expect(el.style.height).toBe('36px')
    expect(w.text()).toContain('My app')
    expect(labels(w)).toEqual(['Minimize', 'Maximize', 'Close'])
  })

  it('emits minimize, maximize and close from its buttons', async () => {
    const w = mount(MBar)
    await w.find('[aria-label="Minimize"]').trigger('click')
    await w.find('[aria-label="Maximize"]').trigger('click')
    await w.find('[aria-label="Close"]').trigger('click')
    expect(w.emitted('minimize')).toHaveLength(1)
    expect(w.emitted('maximize')).toHaveLength(1)
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('maximized switches the button to restore', () => {
    const w = mount(MBar, { props: { maximized: true } })
    expect(labels(w)).toContain('Restore')
    expect(labels(w)).not.toContain('Maximize')
  })

  it('double-clicking the bar maximizes, unless turned off', async () => {
    const w = mount(MBar)
    await w.trigger('dblclick')
    expect(w.emitted('maximize')).toHaveLength(1)
    const off = mount(MBar, { props: { doubleClickMaximize: false } })
    await off.trigger('dblclick')
    expect(off.emitted('maximize')).toBeUndefined()
  })

  it('double-clicking a control or slot content does not maximize', async () => {
    const w = mount(MBar, { slots: { trailing: () => h('button', { 'aria-label': 'Settings' }) } })
    await w.find('[aria-label="Close"]').trigger('dblclick')
    await w.find('[aria-label="Minimize"]').trigger('dblclick')
    await w.find('[aria-label="Settings"]').trigger('dblclick')
    expect(w.emitted('maximize')).toBeUndefined()
  })

  it('hides single controls, or all of them', () => {
    expect(labels(mount(MBar, { props: { maximizable: false } }))).toEqual(['Minimize', 'Close'])
    expect(labels(mount(MBar, { props: { minimizable: false, closable: false } }))).toEqual(['Maximize'])
    expect(labels(mount(MBar, { props: { controls: false } }))).toEqual([])
  })

  it('on macOS it leaves room for the traffic lights and draws no controls by default', () => {
    const w = mount(MBar, { props: { platform: 'macos' } })
    expect(labels(w)).toEqual([])
    expect((w.element.firstElementChild as HTMLElement).style.width).toBe('78px')
    // ...unless asked to
    expect(labels(mount(MBar, { props: { platform: 'macos', controls: true } }))).toHaveLength(3)
  })

  it('tells an image src from a Material Symbol name', () => {
    expect(mount(MBar, { props: { icon: '/logo.png' } }).find('img').attributes('src')).toBe('/logo.png')
    expect(mount(MBar, { props: { icon: 'data:image/svg+xml,x' } }).find('img').exists()).toBe(true)
    const sym = mount(MBar, { props: { icon: 'terminal' } })
    expect(sym.find('img').exists()).toBe(false)
    expect(sym.text()).toContain('terminal')
  })

  it('centered titles float over the bar', () => {
    const w = mount(MBar, { props: { title: 'Centered', titleAlign: 'center' } })
    const title = w.findAll('div').find((d) => d.text() === 'Centered' && d.classes('absolute'))
    expect(title).toBeTruthy()
    expect(title!.classes()).toContain('pointer-events-none')
  })

  // happy-dom drops -webkit-app-region, so the drag/no-drag split itself can't be checked here
  it('renders the default and trailing slots before the controls', () => {
    const w = mount(MBar, { slots: { default: () => h('span', { class: 'tabs' }, 'Tabs'), trailing: () => h('button', { 'aria-label': 'Settings' }) } })
    expect(w.find('.tabs').text()).toBe('Tabs')
    expect(labels(w)[0]).toBe('Settings')
  })
})
