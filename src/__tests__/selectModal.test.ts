import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, type Component } from 'vue'
import MSelect from '../components/MSelect.vue'
import MMultiSelect from '../components/MMultiSelect.vue'
import MAutocomplete from '../components/MAutocomplete.vue'
import MMultiAutocomplete from '../components/MMultiAutocomplete.vue'

// The select family's modal list (mode="modal"): a dialog titled by the label, closed by its close button, the scrim
// or Escape, picking from it updates v-model, and the searchable ones filter it

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

const options = [
  { label: 'Apple', value: 'a' },
  { label: 'Banana', value: 'b' },
  { label: 'Cherry', value: 'c' },
]

interface Case {
  name: string
  comp: Component
  props: Record<string, unknown>
  multiple: boolean
  /** Has a search box in the modal */
  search: boolean
  open: (w: VueWrapper) => Promise<void>
}

const cases: Case[] = [
  { name: 'MSelect', comp: MSelect, props: { modelValue: null }, multiple: false, search: false, open: (w) => w.find('[role="combobox"]').trigger('click') },
  { name: 'MMultiSelect', comp: MMultiSelect, props: { modelValue: [], searchable: true }, multiple: true, search: true, open: (w) => w.find('[aria-haspopup]').trigger('click') },
  { name: 'MAutocomplete', comp: MAutocomplete, props: { modelValue: null }, multiple: false, search: true, open: (w) => w.find('input').trigger('focus') },
  { name: 'MMultiAutocomplete', comp: MMultiAutocomplete, props: { modelValue: [] }, multiple: true, search: true, open: (w) => w.find('input').trigger('focus') },
]

const settle = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
}
const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
const scrim = () => document.body.querySelector<HTMLElement>('.bg-scrim\\/32')
const rows = () => [...document.body.querySelectorAll<HTMLElement>('[role="dialog"] .overflow-y-auto > *')].filter((e) => e.tagName !== 'P')

async function openModal(c: Case, extra: Record<string, unknown> = {}) {
  wrapper = mount(c.comp, {
    props: { options, label: 'Fruit', mode: 'modal', ...c.props, ...extra },
    attachTo: document.body,
    global: { stubs: { transition: false } },
  })
  await c.open(wrapper)
  await settle()
}

async function gone() {
  for (let i = 0; i < 50 && scrim(); i++) await new Promise((r) => setTimeout(r, 10))
  return !scrim()
}

describe.each(cases)('$name modal list', (c) => {
  it('is a modal dialog titled by the label', async () => {
    await openModal(c)
    const d = dialog()
    expect(d).toBeTruthy()
    expect(d!.getAttribute('aria-modal')).toBe('true')
    const title = document.getElementById(d!.getAttribute('aria-labelledby')!)
    expect(title?.textContent?.trim()).toBe('Fruit')
    expect(rows().length).toBe(3)
  })

  it('closes from its close button', async () => {
    await openModal(c)
    dialog()!.querySelector<HTMLElement>('button')!.click()
    expect(await gone()).toBe(true)
  })

  it('closes on a scrim click', async () => {
    await openModal(c)
    scrim()!.click()
    expect(await gone()).toBe(true)
  })

  it('closes on Escape', async () => {
    await openModal(c)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(await gone()).toBe(true)
  })

  it('picks an option', async () => {
    await openModal(c)
    const row = rows()[1]
    ;(row.querySelector<HTMLElement>('input[type="checkbox"]') ?? row).click()
    await settle()
    const emitted = wrapper!.emitted('update:modelValue')
    expect(emitted?.at(-1)?.[0]).toEqual(c.multiple ? ['b'] : 'b')
  })

  it.runIf(c.search)('filters by its search box', async () => {
    await openModal(c)
    const box = dialog()!.querySelector<HTMLInputElement>('input[type="text"]')!
    box.value = 'an'
    box.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    await new Promise((r) => setTimeout(r, 350))
    await settle()
    const texts = rows().map((r) => r.textContent ?? '')
    expect(texts.length).toBe(1)
    expect(texts[0]).toContain('Banana')
  })
})
