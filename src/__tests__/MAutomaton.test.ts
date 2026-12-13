import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MAutomaton from '../components/MAutomaton.vue'
import type { Automaton } from '../composables/automaton'
import { sizePlot } from './plotTestUtils'

const endsAb: Automaton = {
  states: [{ id: 'q0' }, { id: 'q1' }, { id: 'q2', accept: true }],
  start: 'q0',
  transitions: [
    { from: 'q0', to: 'q0', symbol: 'a' },
    { from: 'q0', to: 'q0', symbol: 'b' },
    { from: 'q0', to: 'q1', symbol: 'a' },
    { from: 'q1', to: 'q2', symbol: 'b' },
  ],
}

describe('MAutomaton', () => {
  let restore: () => void
  beforeEach(() => { restore = sizePlot('m3-automaton-canvas', 400, 300) })
  afterEach(() => restore())

  it('draws states, accepting rings, the start arrow and merged transition labels', async () => {
    const w = mount(MAutomaton, { props: { modelValue: endsAb }, attachTo: document.body })
    await nextTick()
    expect(w.findAll('[data-automaton-node]')).toHaveLength(3)
    expect(w.findAll('.m3-automaton-accept')).toHaveLength(1)
    expect(w.find('.m3-automaton-start').exists()).toBe(true)
    // q0 → q0 on a and b share one loop
    expect(w.findAll('.m3-automaton-symbols').map((t) => t.text())).toEqual(['a, b', 'a', 'b'])
    expect(w.text()).toContain('NFA')
    w.unmount()
  })

  it('steps through an input, lighting active states and fired transitions, then accepts', async () => {
    const w = mount(MAutomaton, { props: { modelValue: endsAb, input: 'ab' }, attachTo: document.body })
    await nextTick()
    const active = () => w.findAll('.m3-automaton-node.is-active').map((n) => n.attributes('aria-label')!.split(',')[0])
    expect(active()).toEqual(['State q0'])
    const vm = w.vm as unknown as { step: () => void; back: () => void; runToEnd: () => void; reset: () => void }
    vm.step()
    await nextTick()
    expect(active()).toEqual(['State q0', 'State q1'])
    expect(w.findAll('.m3-automaton-edge.is-fired')).toHaveLength(2)
    expect(w.find('.m3-automaton-cell.is-current').text()).toBe('a')
    vm.step()
    await nextTick()
    expect(w.emitted('update:position')!.map((e) => e[0])).toEqual([1, 2])
    expect(w.emitted('result')![0]![0]).toEqual({ input: 'ab', accepted: true })
    expect(w.text()).toContain('Accepted')
    expect(w.findAll('.m3-automaton-node.is-accepted')).toHaveLength(1)
    vm.back()
    await nextTick()
    expect(w.text()).not.toContain('Accepted')
    w.unmount()
  })

  it('rejects, and restarts when the input changes', async () => {
    const w = mount(MAutomaton, { props: { modelValue: endsAb, input: 'ba' }, attachTo: document.body })
    await nextTick()
    ;(w.vm as unknown as { runToEnd: () => void }).runToEnd()
    await nextTick()
    expect(w.text()).toContain('Rejected')
    const field = w.find('.m3-automaton-sim input')
    await field.setValue('aab')
    expect(w.emitted('update:input')!.at(-1)).toEqual(['aab'])
    expect(w.findAll('.m3-automaton-cell')).toHaveLength(3)
    expect(w.text()).not.toContain('Rejected')
    w.unmount()
  })

  it('plays on a timer and stops at the end', async () => {
    vi.useFakeTimers()
    const w = mount(MAutomaton, { props: { modelValue: endsAb, input: 'aab', speed: 100 }, attachTo: document.body })
    await nextTick()
    await w.find('[aria-label="Play"]').trigger('click')
    vi.advanceTimersByTime(350)
    await nextTick()
    expect(w.emitted('result')).toHaveLength(1)
    expect(w.find('[aria-label="Play"]').exists()).toBe(true)
    vi.useRealTimers()
    w.unmount()
  })

  it('edits: adds a state on tap, toggles accepting, deletes with its transitions', async () => {
    const w = mount(MAutomaton, {
      props: { modelValue: endsAb, editable: true, tool: 'state', 'onUpdate:modelValue': (a: Automaton) => w.setProps({ modelValue: a }) },
      attachTo: document.body,
    })
    await nextTick()
    await w.find('.m3-automaton-canvas').trigger('click', { clientX: 200, clientY: 150 })
    let model = w.emitted('update:modelValue')!.at(-1)![0] as Automaton
    expect(model.states.map((s) => s.id)).toEqual(['q0', 'q1', 'q2', 'q3'])
    expect(model.states.every((s) => s.x != null)).toBe(true)
    await nextTick()
    // The new state is selected: the inspector toggles it accepting
    await w.find('[aria-label="Accepting state"]').trigger('click')
    model = w.emitted('update:modelValue')!.at(-1)![0] as Automaton
    expect(model.states.find((s) => s.id === 'q3')!.accept).toBe(true)
    await nextTick()
    // Delete q1 from the keyboard: its two transitions go too
    const q1 = w.findAll('[data-automaton-node]')[1]!
    await q1.trigger('keydown', { key: 'Delete' })
    model = w.emitted('update:modelValue')!.at(-1)![0] as Automaton
    expect(model.states.map((s) => s.id)).toEqual(['q0', 'q2', 'q3'])
    expect(model.transitions).toHaveLength(2)
    w.unmount()
  })

  it('adds a transition from the keyboard in the transition tool and edits its symbols', async () => {
    const w = mount(MAutomaton, {
      props: { modelValue: endsAb, editable: true, tool: 'transition', 'onUpdate:modelValue': (a: Automaton) => w.setProps({ modelValue: a }) },
      attachTo: document.body,
    })
    await nextTick()
    const nodes = w.findAll('[data-automaton-node]')
    await nodes[2]!.trigger('keydown', { key: 'Enter' })
    await nodes[0]!.trigger('keydown', { key: 'Enter' })
    let model = w.emitted('update:modelValue')!.at(-1)![0] as Automaton
    expect(model.transitions.at(-1)).toEqual({ from: 'q2', to: 'q0', symbol: 'a' })
    await nextTick()
    const field = w.find('input[aria-label^="Symbols"]')
    await field.setValue('a, b')
    await field.trigger('change')
    model = w.emitted('update:modelValue')!.at(-1)![0] as Automaton
    expect(model.transitions.at(-1)).toEqual({ from: 'q2', to: 'q0', symbol: 'a, b' })
    w.unmount()
  })
})
