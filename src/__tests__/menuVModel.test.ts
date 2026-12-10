import { describe, it, expect, beforeEach } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import MMenu from '../components/MMenu.vue'
import MContextMenu from '../components/MContextMenu.vue'
import MMenuItem from '../components/MMenuItem.vue'

// v-model opens and closes a menu from outside (Compose's expanded), and open / close events report it
beforeEach(() => { document.body.innerHTML = '' })
const tick = async () => { for (let i = 0; i < 3; i++) await nextTick() }
const finish = async () => { document.querySelectorAll<HTMLElement>('[role=menu]').forEach((el) => el.getAnimations().forEach((a) => a.finish())); await tick() }

describe('menu v-model', () => {
  it('MMenu: v-model opens and closes it; the trigger and items update the model; open/close events', async () => {
    const shown = ref(false)
    const events: string[] = []
    const w = mount(
      defineComponent({ setup: () => () => h(MMenu, {
        modelValue: shown.value,
        'onUpdate:modelValue': (v: boolean) => { shown.value = v },
        onOpen: () => events.push('open'),
        onClose: () => events.push('close'),
      }, {
        trigger: () => h('button', { class: 'trigger' }, 'Options'),
        default: () => [h(MMenuItem, { class: 'edit' }, () => 'Edit')],
      }) }),
      { attachTo: document.body, global: { stubs: { transition: false } } },
    )
    await tick()
    shown.value = true
    await tick()
    expect(document.querySelector('[role=menu]')).not.toBeNull()
    shown.value = false
    await tick()
    await finish()
    expect(document.querySelector('[role=menu]')).toBeNull()
    document.querySelector<HTMLElement>('.trigger')!.click()
    await tick()
    expect(shown.value).toBe(true)
    document.querySelector<HTMLElement>('.edit button')!.click()
    await tick()
    expect(shown.value).toBe(false)
    expect(events).toEqual(['open', 'close', 'open', 'close'])
    w.unmount()
  })

  it('MMenu: starts open with v-model true', async () => {
    const w = mount(MMenu, { props: { modelValue: true }, slots: { trigger: () => h('button', 'x'), default: () => h(MMenuItem, null, () => 'Edit') }, attachTo: document.body, global: { stubs: { transition: false } } })
    await tick()
    expect(document.querySelector('[role=menu]')).not.toBeNull()
    w.unmount()
  })

  it('MContextMenu: v-model true opens it at the area, false closes it', async () => {
    const shown = ref(false)
    const w = mount(
      defineComponent({ setup: () => () => h(MContextMenu, { modelValue: shown.value, 'onUpdate:modelValue': (v: boolean) => { shown.value = v } }, {
        trigger: () => h('div', { class: 'area' }, 'area'),
        default: () => [h(MMenuItem, null, () => 'Copy')],
      }) }),
      { attachTo: document.body, global: { stubs: { transition: false } } },
    )
    shown.value = true
    await tick()
    expect(document.querySelector('[role=menu]')).not.toBeNull()
    shown.value = false
    await tick()
    await finish()
    expect(document.querySelector('[role=menu]')).toBeNull()
    document.querySelector('.area')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 5, clientY: 5 }))
    await tick()
    expect(shown.value).toBe(true)
    w.unmount()
  })
})

describe('MMenu disabled', () => {
  it("doesn't open from the trigger or v-model, and closes when disabled while open", async () => {
    const w = mount(MMenu, { props: { disabled: true }, slots: { trigger: () => h('button', { class: 't' }, 'x'), default: () => h(MMenuItem, null, () => 'Edit') }, attachTo: document.body, global: { stubs: { transition: false } } })
    document.querySelector<HTMLElement>('.t')!.click()
    await tick()
    expect(document.querySelector('[role=menu]')).toBeNull()
    await w.setProps({ modelValue: true })
    await tick()
    expect(document.querySelector('[role=menu]')).toBeNull()
    await w.setProps({ disabled: false, modelValue: undefined })
    document.querySelector<HTMLElement>('.t')!.click()
    await tick()
    expect(document.querySelector('[role=menu]')).not.toBeNull()
    await w.setProps({ disabled: true })
    await tick()
    await finish()
    expect(document.querySelector('[role=menu]')).toBeNull()
    w.unmount()
  })
})
