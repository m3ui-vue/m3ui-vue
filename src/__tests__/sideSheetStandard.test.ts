import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSideSheet from '../components/MSideSheet.vue'

let w: VueWrapper | undefined
afterEach(() => { w?.unmount(); w = undefined; document.body.innerHTML = '' })

// Widget.Material3.SideSheet: in the layout, surface, no scrim, no modal semantics
describe('MSideSheet standard (modal=false)', () => {
  it('renders in place, without a scrim or dialog semantics, in surface', async () => {
    w = mount({ components: { MSideSheet }, template: '<div class="row"><main>Content</main><MSideSheet :model-value="true" :modal="false" title="Filters">Body</MSideSheet></div>' }, { attachTo: document.body })
    await nextTick()
    const wrap = document.querySelector('.row > .m3-side-sheet-standard')!
    expect(wrap).toBeTruthy()
    expect(document.querySelector('[data-sheet-scrim]')).toBeNull()
    const aside = wrap.querySelector('aside')!
    expect(aside.getAttribute('role')).toBeNull()
    expect(aside.className).toContain('bg-surface')
    expect(aside.className).not.toContain('shadow-elevation')
    expect(aside.textContent).toContain('Filters')
  })

  it('the close button asks to close; closed it is inert and hidden after the spring', async () => {
    w = mount(MSideSheet, { props: { modelValue: true, modal: false, title: 'Filters' }, attachTo: document.body })
    await nextTick()
    ;(document.querySelector('[data-sheet-close]') as HTMLElement).click()
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    await w.setProps({ modelValue: false })
    expect(document.querySelector('aside')!.hasAttribute('inert')).toBe(true)
    const end = performance.now() + 1200
    while (performance.now() < end) await new Promise((r) => requestAnimationFrame(r))
    expect((document.querySelector('.m3-side-sheet-standard') as HTMLElement).style.display).toBe('none')
  })

  it('does not lock scrolling or take Escape', async () => {
    w = mount(MSideSheet, { props: { modelValue: true, modal: false }, attachTo: document.body })
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(w.emitted('update:modelValue')).toBeUndefined()
    expect(document.body.style.overflow).not.toBe('hidden')
  })
})
