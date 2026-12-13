import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MCheckbox from '../components/MCheckbox.vue'
import MBreadcrumbs from '../components/MBreadcrumbs.vue'
import MJsonViewer from '../components/MJsonViewer.vue'
import MContainer from '../components/MContainer.vue'

describe('small a11y attributes', () => {
  it('MCheckbox sets the native indeterminate state', () => {
    const w = mount(MCheckbox, { props: { modelValue: false, indeterminate: true } })
    expect((w.find('input').element as HTMLInputElement).indeterminate).toBe(true)
  })
  it('MBreadcrumbs marks the last item as the current page', () => {
    const w = mount(MBreadcrumbs, { props: { items: [{ label: 'Home' }, { label: 'Docs' }] } })
    expect(w.find('[aria-current="page"]').text()).toContain('Docs')
  })
  it('MJsonViewer toggles expose aria-expanded', async () => {
    const w = mount(MJsonViewer, { props: { data: { a: { b: 1 } }, expandDepth: 0 } })
    const b = w.find('button')
    expect(b.attributes('aria-expanded')).toBe('false')
    await b.trigger('click')
    expect(b.attributes('aria-expanded')).toBe('true')
  })
  it('MContainer xs has a real max width', () => {
    expect(mount(MContainer, { props: { maxWidth: 'xs' } }).classes()).toContain('max-w-[480px]')
  })
})

describe('MListItem outside a <ul>', () => {
  it('never shows the browser bullet: every <li> it renders is list-none', async () => {
    const { mount } = await import('@vue/test-utils')
    const { default: MListItem } = await import('../components/MListItem.vue')
    for (const props of [{ headline: 'Plain' }, { headline: 'Click', clickable: true }, { headline: 'Link', href: '#' }]) {
      const w = mount({ components: { MListItem }, template: '<div><MListItem v-bind="p" /></div>', data: () => ({ p: props }) })
      for (const li of w.findAll('li')) expect(li.classes()).toContain('list-none')
      w.unmount()
    }
  })
})

describe('MCircleProgressBar percentage', () => {
  it('drops the percentage in a ring too small to hold it, keeps it at the usual sizes', async () => {
    const { mount } = await import('@vue/test-utils')
    const { default: MCircleProgressBar } = await import('../components/MCircleProgressBar.vue')
    expect(mount(MCircleProgressBar, { props: { value: 62, size: 20 } }).find('text').exists()).toBe(false)
    expect(mount(MCircleProgressBar, { props: { value: 62, size: 40 } }).find('text').text()).toBe('62%')
  })
})
