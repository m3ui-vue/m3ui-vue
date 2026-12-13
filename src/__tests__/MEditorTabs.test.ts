import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MEditorTabs from '../components/MEditorTabs.vue'
import type { EditorTab } from '../components/MEditorTabs.vue'

const tabs: EditorTab[] = [
  { id: 'readme', label: 'README.md', icon: 'article', pinned: true },
  { id: 'app', label: 'App.vue', icon: 'code', dirty: true },
  { id: 'main', label: 'main.ts', icon: 'code' },
  { id: 'css', label: 'style.css', icon: 'palette' },
]

const proto = HTMLElement.prototype
const saved = ['offsetLeft', 'offsetWidth'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const)
afterEach(() => {
  for (const [k, d] of saved) {
    if (d) Object.defineProperty(proto, k, d)
    else delete (proto as unknown as Record<string, unknown>)[k]
  }
  document.body.innerHTML = ''
})
// Every tab 100px wide, end to end
function layout() {
  Object.defineProperty(proto, 'offsetLeft', {
    configurable: true,
    get(this: HTMLElement) { return this.hasAttribute('data-editor-tab') ? [...this.parentElement!.children].indexOf(this) * 100 : 0 },
  })
  Object.defineProperty(proto, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) { return this.hasAttribute('data-editor-tab') ? 100 : 400 },
  })
}

function setup(props: Record<string, unknown> = {}) {
  return mount(MEditorTabs, { props: { tabs, modelValue: 'main', ...props }, attachTo: document.body })
}
const tabEl = (w: any, id: string) => w.find(`[data-editor-tab="${id}"]`)

describe('MEditorTabs', () => {
  it('renders tabs with the active one selected, pinned compact, dirty dot', () => {
    const w = setup()
    expect(w.findAll('[role="tab"]')).toHaveLength(4)
    expect(tabEl(w, 'main').attributes('aria-selected')).toBe('true')
    expect(tabEl(w, 'main').attributes('tabindex')).toBe('0')
    // Pinned with an icon: no label, no close button
    expect(tabEl(w, 'readme').text()).not.toContain('README.md')
    expect(tabEl(w, 'readme').find('[data-editor-tab-close]').exists()).toBe(false)
    expect(tabEl(w, 'app').find('[data-dirty-dot]').exists()).toBe(true)
    expect(tabEl(w, 'main').find('[data-dirty-dot]').exists()).toBe(false)
  })

  it('opens on click and closes with the button, the middle button and Delete', async () => {
    const w = setup()
    await tabEl(w, 'css').trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['css'])
    await tabEl(w, 'app').find('[data-editor-tab-close]').trigger('click')
    expect((w.emitted('close')![0]![0] as EditorTab).id).toBe('app')
    // The close button doesn't open the tab
    expect(w.emitted('update:modelValue')).toHaveLength(1)
    await tabEl(w, 'css').trigger('auxclick', { button: 1 })
    expect((w.emitted('close')![1]![0] as EditorTab).id).toBe('css')
    await tabEl(w, 'main').trigger('keydown', { key: 'Delete' })
    expect((w.emitted('close')![2]![0] as EditorTab).id).toBe('main')
  })

  it('moves focus with the arrows and cycles with Ctrl+Tab / Ctrl+PageUp', async () => {
    const w = setup()
    await tabEl(w, 'main').trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(tabEl(w, 'css').element)
    await tabEl(w, 'css').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')![0]).toEqual(['css'])
    await w.trigger('keydown', { key: 'Tab', ctrlKey: true })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['css'])
    await w.setProps({ modelValue: 'css' })
    await w.trigger('keydown', { key: 'Tab', ctrlKey: true })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['readme'])
    await w.trigger('keydown', { key: 'PageUp', ctrlKey: true })
    expect(w.emitted('update:modelValue')!.at(-1)).toEqual(['main'])
  })

  it('reorders with Ctrl+Shift+arrows, keeping pinned tabs first', async () => {
    const w = setup()
    await tabEl(w, 'main').trigger('keydown', { key: 'ArrowLeft', ctrlKey: true, shiftKey: true })
    expect((w.emitted('update:tabs')![0]![0] as EditorTab[]).map((t) => t.id)).toEqual(['readme', 'main', 'app', 'css'])
    // Can't pass the pinned tab
    await tabEl(w, 'app').trigger('keydown', { key: 'Home', ctrlKey: true, shiftKey: true })
    expect(w.emitted('update:tabs')).toHaveLength(1)
  })

  it('reorders by dragging', async () => {
    layout()
    const w = setup()
    await nextTick()
    const el = tabEl(w, 'app').element as HTMLElement
    el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 150, clientY: 10, pointerType: 'mouse', bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 200, clientY: 10, pointerType: 'mouse' }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 370, clientY: 10, pointerType: 'mouse' }))
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 370, clientY: 10, pointerType: 'mouse' }))
    expect((w.emitted('update:tabs')![0]![0] as EditorTab[]).map((t) => t.id)).toEqual(['readme', 'main', 'css', 'app'])
  })

  it('emits tabDragOut when a tab is dragged out of the row (detachable)', async () => {
    layout()
    const w = setup({ detachable: true })
    await nextTick()
    const list = w.find('[role="tablist"]').element as HTMLElement
    list.getBoundingClientRect = () => ({ top: 0, bottom: 40, left: 0, right: 400, width: 400, height: 40, x: 0, y: 0, toJSON() {} })
    const el = tabEl(w, 'css').element as HTMLElement
    el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 350, clientY: 10, pointerType: 'mouse', bubbles: true }))
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 352, clientY: 30, pointerType: 'mouse' }))
    expect(w.emitted('tabDragOut')).toBeUndefined()
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 360, clientY: 120, pointerType: 'mouse' }))
    const out = w.emitted('tabDragOut')![0]![0] as { tab: EditorTab; x: number; y: number }
    expect(out.tab.id).toBe('css')
    expect([out.x, out.y]).toEqual([360, 120])
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 360, clientY: 120, pointerType: 'mouse' }))
    expect(w.emitted('update:tabs')).toBeUndefined()
  })

  it('emits add', async () => {
    const w = setup({ addable: true })
    await w.find('[data-editor-tabs-add]').trigger('click')
    expect(w.emitted('add')).toHaveLength(1)
  })
})
