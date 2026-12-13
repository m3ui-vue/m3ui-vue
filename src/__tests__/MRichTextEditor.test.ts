import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import MRichTextEditor from '../components/MRichTextEditor.vue'

describe('MRichTextEditor fill', () => {
  it('grows with its content by default, from minHeight', () => {
    const w = mount(MRichTextEditor, { props: { modelValue: '', minHeight: '120px' } })
    const content = w.find('.rte-content')
    expect((content.element as HTMLElement).style.minHeight).toBe('120px')
    expect(content.classes()).not.toContain('overflow-y-auto')
    w.unmount()
  })

  it('fills its height and scrolls the text inside with fill', () => {
    const w = mount(MRichTextEditor, { props: { modelValue: '', fill: true } })
    // The editor box (the root is the box plus its validation message)
    expect(w.find('div.rounded-lg').classes()).toContain('flex-col')
    const content = w.find('.rte-content')
    expect(content.classes()).toEqual(expect.arrayContaining(['flex-1', 'min-h-0', 'overflow-y-auto']))
    expect((content.element as HTMLElement).style.minHeight).toBe('')
    w.unmount()
  })
})

describe('MRichTextEditor variant', () => {
  it('keeps the outlined editor by default', () => {
    const w = mount(MRichTextEditor, { props: { modelValue: '' } })
    const root = w.find('div.rounded-lg')
    expect(root.classes()).toEqual(expect.arrayContaining(['border', 'border-outline-variant']))
    expect(root.attributes('data-variant')).toBeUndefined()
    expect(w.find('.rte-content').classes()).toContain('bg-surface')
    w.unmount()
  })

  it('expressive: a tonal tile with a floating toolbar of morphing filled toggles', async () => {
    const w = mount(MRichTextEditor, { props: { modelValue: '<p><strong>Hi</strong></p>', variant: 'expressive' }, attachTo: document.body })
    const root = w.find('[data-variant="expressive"]')
    expect(root.classes()).toEqual(expect.arrayContaining(['m3-editor-x', 'rounded-xl', 'bg-surface-container-low']))
    expect(root.classes()).not.toContain('border')
    expect(w.find('.rte-content').classes()).toEqual(expect.arrayContaining(['m3-rte-x', 'bg-surface-container-low']))
    await vi.waitFor(() => expect(w.find('[data-rte-toolbar]').exists()).toBe(true), { timeout: 10000 })
    const bold = w.findAllComponents({ name: 'MIconButton' }).find((b) => b.props('icon') === 'format_bold')!
    expect(bold.props('variant')).toBe('filled')
    expect(bold.props('morph')).toBe(true)
    expect(typeof bold.props('checked')).toBe('boolean')
    const undo = w.findAllComponents({ name: 'MIconButton' }).find((b) => b.props('icon') === 'undo')!
    expect(undo.props('checked')).toBeUndefined()
    w.unmount()
  })

  it('expressive-contained: the document in a surface tile, the error as a ring', () => {
    const w = mount(MRichTextEditor, { props: { modelValue: '', variant: 'expressive-contained', error: 'Required' } })
    const root = w.find('[data-variant="expressive-contained"]')
    expect(root.classes()).toEqual(expect.arrayContaining(['m3-editor-x-contained', 'shadow-[inset_0_0_0_2px_var(--color-error)]']))
    expect(w.find('.rte-content').classes()).toEqual(expect.arrayContaining(['rounded-lg-increased', 'bg-surface']))
    w.unmount()
  })
})
