import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MProofSteps, { type ProofStep } from '../components/MProofSteps.vue'

const steps: ProofStep[] = [
  { expr: '2x + 3 = 7' },
  { expr: '2x = 4', reason: 'subtract 3 from both sides', substeps: [{ expr: '2x + 3 − 3 = 7 − 3' }, { expr: '2x = 4', reason: 'simplify' }] },
  { expr: 'x = 2', reason: 'divide both sides by 2' },
]

describe('MProofSteps', () => {
  it('shows every step with its reason and number', () => {
    const w = mount(MProofSteps, { props: { steps } })
    expect(w.text()).toContain('2x + 3 = 7')
    expect(w.text()).toContain('divide both sides by 2')
    expect(w.findAll('.m3-proof-badge').map((b) => b.text()).slice(0, 3)).toEqual(['1', '2', '2.1'])
    expect(w.find('button').text()).toContain('Show details')
  })

  it('unfolds substeps', async () => {
    const w = mount(MProofSteps, { props: { steps } })
    const toggle = w.find('button[aria-expanded]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(toggle.text()).toContain('Hide details')
  })

  it('reveals one step at a time, announces it, and completes', async () => {
    const w = mount(MProofSteps, { props: { steps, stepwise: true } })
    const inertCount = () => w.findAll('.m3-proof-list:not(.m3-proof-sub) > .m3-proof-item').filter((li) => li.element.querySelector(':scope > .m3-collapse > [inert]')).length
    expect(inertCount()).toBe(2)
    const next = () => w.findAll('button').find((b) => b.text().includes('Next step'))!
    await next().trigger('click')
    expect(w.emitted('update:revealed')!.at(-1)).toEqual([2])
    expect(inertCount()).toBe(1)
    expect(w.find('[aria-live]').text()).toBe('Step 2: 2x = 4 — subtract 3 from both sides')
    await w.findAll('button').find((b) => b.text().includes('Show all steps'))!.trigger('click')
    expect(w.emitted('complete')).toHaveLength(1)
    expect(w.findAll('button').some((b) => b.text().includes('Next step'))).toBe(false)
    await w.findAll('button').find((b) => b.text().includes('Start over'))!.trigger('click')
    expect(w.emitted('update:revealed')!.at(-1)).toEqual([1])
  })

  it('typesets through the expr slot, also in substeps', async () => {
    const w = mount(MProofSteps, {
      props: { steps, expandAll: true },
      slots: { expr: ({ step, path }: { step: ProofStep; path: number[] }) => h('b', { class: 'tex' }, `${path.join('.')}:${step.expr}`) },
    })
    await nextTick()
    const texts = w.findAll('.tex').map((t) => t.text())
    expect(texts).toContain('1.0:2x + 3 − 3 = 7 − 3')
    expect(texts[0]).toBe('0:2x + 3 = 7')
  })
})
