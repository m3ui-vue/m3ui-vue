import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MModelSelector from '../components/MModelSelector.vue'
import MPromptInput from '../components/MPromptInput.vue'
import type { AiModel } from '../components/MModelSelector.vue'

const models: AiModel[] = [
  { value: 'nova', label: 'Nova Pro', provider: 'Northwind', capabilities: ['vision', 'tools'], context: 200_000, speed: 2, cost: 3 },
  { value: 'nova-mini', label: 'Nova Mini', provider: 'Northwind', speed: 3, cost: 1 },
  { value: 'sage', label: 'Sage', provider: 'Lumen', capabilities: ['reasoning'], description: 'Thinks before it answers' },
  { value: 'old', label: 'Legacy', provider: 'Lumen', disabled: true },
]

afterEach(() => {
  document.body.innerHTML = ''
})

describe('MModelSelector', () => {
  it('lists models grouped by provider with capabilities, context and hints', () => {
    const w = mount(MModelSelector, { props: { models, variant: 'list', modelValue: 'sage' } })
    const groups = w.findAll('[role="group"]')
    expect(groups.map((g) => g.attributes('aria-label'))).toEqual(['Northwind', 'Lumen'])
    expect(w.text()).toContain('Vision')
    expect(w.text()).toContain('200K context')
    expect(w.find('[aria-label="Speed 2 of 3"]').exists()).toBe(true)
    expect(w.find('[aria-label="Cost 3 of 3"]').exists()).toBe(true)
    const selected = w.find('[role="option"][aria-selected="true"]')
    expect(selected.text()).toContain('Sage')
  })

  it('picks a model on click, skips disabled ones', async () => {
    const w = mount(MModelSelector, { props: { models, variant: 'list', modelValue: 'nova' } })
    const opts = w.findAll('[role="option"]')
    await opts[3]!.trigger('click')
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await opts[2]!.trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['sage'])
    expect((w.emitted('change')![0]![0] as AiModel).value).toBe('sage')
  })

  it('filters by search and picks with the keyboard', async () => {
    const w = mount(MModelSelector, { props: { models, variant: 'list', searchable: true } })
    const input = w.find('input')
    await input.setValue('reason')
    expect(w.findAll('[role="option"]').map((o) => o.text())).toEqual([expect.stringContaining('Sage')])
    await input.setValue('zzz')
    expect(w.text()).toContain('No models match')
    await input.setValue('nova')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')![0]).toEqual(['nova-mini'])
  })

  it('opens the menu from its button and closes after picking', async () => {
    const w = mount(MModelSelector, { props: { models, modelValue: 'nova' }, attachTo: document.body })
    const btn = w.find('button')
    expect(btn.text()).toContain('Nova Pro')
    await btn.trigger('click')
    await nextTick()
    const panel = document.body.querySelector('.m3-model-selector__panel')
    expect(panel).toBeTruthy()
    ;(panel!.querySelectorAll('[role="option"]')[2] as HTMLElement).click()
    await nextTick()
    expect(w.emitted('update:modelValue')![0]).toEqual(['sage'])
    expect(btn.attributes('aria-expanded')).toBe('false')
    w.unmount()
  })

  it('fills MPromptInput\'s model slot', () => {
    const w = mount(MPromptInput, {
      slots: { model: () => 'custom picker' },
      props: { models: [{ value: 'a', label: 'Built-in' }] },
    })
    expect(w.text()).toContain('custom picker')
    expect(w.text()).not.toContain('Built-in')
  })
})
