import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'
import MMenuGroup from '../components/MMenuGroup.vue'

// MMenuGroup is Compose's DropdownMenuGroup: a title over a divider, its own box in an expressive menu, and a
// v-model that drives its items (one choice, or with `multiple` on/off settings in an array)
beforeEach(() => { document.body.innerHTML = '' })

async function open(content: () => any, variant: 'standard' | 'expressive' = 'expressive') {
  const w = mount(
    defineComponent({ setup: () => () => h(MMenu, { variant }, { trigger: () => h('button', { class: 'trigger' }, 'open'), default: content }) }),
    { attachTo: document.body, global: { stubs: { transition: false } } },
  )
  document.querySelector<HTMLElement>('.trigger')!.click()
  await nextTick()
  await nextTick()
  return w
}
const item = (label: string) => [...document.querySelectorAll<HTMLElement>('[role^=menuitem], button')].find((b) => b.textContent?.trim().endsWith(label))!

describe('MMenuGroup', () => {
  it('title and divider; each group its own box in an expressive menu', async () => {
    const w = await open(() => [
      h(MMenuGroup, { title: 'Sort by' }, () => [h(MMenuItem, null, () => 'Name')]),
      h(MMenuGroup, { title: 'View' }, () => [h(MMenuItem, null, () => 'Grid')]),
    ])
    const boxes = document.querySelectorAll('[data-m3-menu-group]')
    expect(boxes).toHaveLength(2)
    const g = boxes[0]!.querySelector('[role=group]')!
    expect(g.getAttribute('aria-label')).toBe('Sort by')
    expect(g.textContent).toContain('Sort by')
    expect(g.querySelector('hr')).not.toBeNull()
    w.unmount()
  })

  it('v-model: one choice among the items with a value', async () => {
    const value = ref('name')
    const w = await open(() => [
      h(MMenuGroup, { modelValue: value.value, 'onUpdate:modelValue': (v: any) => { value.value = v } }, () => [
        h(MMenuItem, { value: 'name' }, () => 'Name'),
        h(MMenuItem, { value: 'date' }, () => 'Date'),
      ]),
    ])
    expect(item('Name').getAttribute('role')).toBe('menuitemradio')
    expect(item('Name').getAttribute('aria-checked')).toBe('true')
    expect(item('Date').getAttribute('aria-checked')).toBe('false')
    item('Date').click()
    await nextTick()
    expect(value.value).toBe('date')
    w.unmount()
  })

  it('v-model with multiple: toggles values in an array and stays open', async () => {
    const value = ref<string[]>(['bold'])
    const w = await open(() => [
      h(MMenuGroup, { multiple: true, modelValue: value.value, 'onUpdate:modelValue': (v: any) => { value.value = v } }, () => [
        h(MMenuItem, { value: 'bold' }, () => 'Bold'),
        h(MMenuItem, { value: 'italic' }, () => 'Italic'),
      ]),
    ])
    expect(item('Bold').getAttribute('role')).toBe('menuitemcheckbox')
    item('Italic').click()
    await nextTick()
    expect(value.value).toEqual(['bold', 'italic'])
    item('Bold').click()
    await nextTick()
    expect(value.value).toEqual(['italic'])
    expect(document.querySelector('[data-m3-menu-group], .fixed.z-500')).not.toBeNull()
    w.unmount()
  })

  it('free content gets the group box', async () => {
    const w = await open(() => [
      h(MMenuItem, null, () => 'Cut'),
      h(MMenuGroup, null, () => [h('div', { class: 'free' }, [h('button', 'A'), h('button', 'B')])]),
    ])
    expect(document.querySelector('[data-m3-menu-group] .free')).not.toBeNull()
    expect(document.querySelectorAll('[data-m3-menu-group]')).toHaveLength(2)
    w.unmount()
  })

  it('supportingText: a second line under the label', async () => {
    const w = await open(() => [h(MMenuItem, { supportingText: 'Opens the editor' }, () => 'Edit')], 'standard')
    const b = item('Opens the editor')
    expect(b.querySelector('.text-body-medium')!.textContent).toBe('Opens the editor')
    w.unmount()
  })

  it('a selectable item with supportingText keeps 2dp above and below', async () => {
    const w = await open(() => [h(MMenuItem, { selected: false, supportingText: 'Newest first' }, () => 'Date')])
    expect(item('Newest first').className).toMatch(/\bmy-0\.5\b/)
    w.unmount()
  })
})

describe('choiceGap', () => {
  it('spaces selectable items only when asked', async () => {
    const mk = (choiceGap?: boolean) => mount(
      defineComponent({ setup: () => () => h(MMenu, { choiceGap }, { trigger: () => h('button', { class: 'trigger' }, 'open'), default: () => [h(MMenuItem, { selected: true }, () => 'A'), h(MMenuItem, null, () => 'Plain')] }) }),
      { attachTo: document.body, global: { stubs: { transition: false } } },
    )
    for (const [gap, expected] of [[undefined, false], [true, true]] as const) {
      document.body.innerHTML = ''
      const w = mk(gap)
      document.querySelector<HTMLElement>('.trigger')!.click()
      await nextTick()
      await nextTick()
      expect(/\bmy-px\b/.test(item('A').className)).toBe(expected)
      expect(item('Plain').className).not.toMatch(/\bmy-px\b/)
      w.unmount()
    }
  })
})
