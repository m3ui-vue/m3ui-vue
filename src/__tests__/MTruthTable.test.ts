import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTruthTable from '../components/MTruthTable.vue'
import {
  evaluateLogic, logicCombinations, logicSubexpressions, logicToString, logicVariables, parseLogic, truthTable, LogicExprError,
} from '../composables/logicExpr'

describe('logicExpr', () => {
  it('reads every notation the same way', () => {
    const forms = ['p and not q', 'p && !q', 'p ∧ ¬q', 'p & ~q', "p q'", 'p · ¬q', 'p * !q']
    for (const f of forms) expect(truthTable(f).rows.map((r) => r.result)).toEqual([false, false, true, false])
  })

  it('has the usual precedence: not, and, xor, or, implies (right), iff', () => {
    expect(logicToString('a or b and c')).toBe('a ∨ b ∧ c')
    expect(logicToString('(a or b) and c')).toBe('(a ∨ b) ∧ c')
    expect(logicToString('a -> b -> c')).toBe('a → b → c')
    expect(logicToString('(a -> b) -> c')).toBe('(a → b) → c')
    expect(logicToString('a <-> b xor c')).toBe('a ↔ b ⊕ c')
    expect(logicToString('not (a and b)')).toBe('¬(a ∧ b)')
    expect(evaluateLogic('a or b and c', { a: true, b: false, c: false })).toBe(true)
    expect(evaluateLogic('a -> b -> c', { a: true, b: false, c: false })).toBe(true)
  })

  it('evaluates every operator', () => {
    const t = (e: string) => truthTable(e, { variables: ['a', 'b'] }).rows.map((r) => +r.result).join('')
    expect(t('a and b')).toBe('0001')
    expect(t('a or b')).toBe('0111')
    expect(t('a xor b')).toBe('0110')
    expect(t('a -> b')).toBe('1101')
    expect(t('a <-> b')).toBe('1001')
    expect(t('a ↑ b')).toBe('1110')
    expect(t('a nor b')).toBe('1000')
    expect(t('a and 1')).toBe('0011')
    expect(t('a or false')).toBe('0011')
  })

  it('classifies tautologies and contradictions', () => {
    expect(truthTable('p or not p').kind).toBe('tautology')
    expect(truthTable('p and not p').kind).toBe('contradiction')
    expect(truthTable('p -> q').kind).toBe('contingency')
  })

  it('orders rows and variables', () => {
    expect(logicCombinations(2)).toEqual([[false, false], [false, true], [true, false], [true, true]])
    expect(logicCombinations(2, 'true-first')[0]).toEqual([true, true])
    expect(logicVariables('q and p or q')).toEqual(['q', 'p'])
    expect(truthTable('q and p', { variables: ['p'] }).variables).toEqual(['p', 'q'])
  })

  it('lists the parts innermost first', () => {
    expect(logicSubexpressions('(p -> q) and not p').map((n) => logicToString(n))).toEqual(['p → q', '¬p', '(p → q) ∧ ¬p'])
  })

  it('reports where it fails', () => {
    expect(() => parseLogic('p and')).toThrow(LogicExprError)
    try { parseLogic('p ? q') } catch (e) { expect((e as LogicExprError).index).toBe(2) }
    expect(() => parseLogic('(p or q')).toThrow(/Missing/)
  })
})

describe('MTruthTable', () => {
  it('tabulates an expression with a header in symbols', () => {
    const w = mount(MTruthTable, { props: { expression: 'p -> q' } })
    expect(w.findAll('th').map((t) => t.text())).toEqual(['p', 'q', 'p → q'])
    const rows = w.findAll('tbody tr')
    expect(rows).toHaveLength(4)
    expect(rows.map((r) => r.findAll('td').map((c) => c.text()).join(''))).toEqual(['001', '011', '100', '111'])
  })

  it('shows step columns, T/F letters and true-first order', () => {
    const w = mount(MTruthTable, { props: { expression: 'not p or q', steps: true, format: 'tf', order: 'true-first' } })
    expect(w.findAll('th').map((t) => t.text())).toEqual(['p', 'q', '¬p', '¬p ∨ q'])
    expect(w.find('tbody tr').findAll('td').map((c) => c.text())).toEqual(['T', 'T', 'F', 'T'])
  })

  it('highlights rows', async () => {
    const w = mount(MTruthTable, { props: { expression: 'a and b', highlight: 'true' } })
    expect(w.findAll('tbody tr').map((r) => r.attributes('data-highlighted') != null)).toEqual([false, false, false, true])
    await w.setProps({ highlight: [0, 2] })
    expect(w.findAll('tbody tr').map((r) => r.attributes('data-highlighted') != null)).toEqual([true, false, true, false])
  })

  it('editable outputs from a list of variables', async () => {
    const w = mount(MTruthTable, {
      props: { variables: ['A', 'B'], editable: true, modelValue: [false, false, false, false], 'onUpdate:modelValue': (v: boolean[]) => w.setProps({ modelValue: v }) },
      attachTo: document.body,
    })
    expect(w.findAll('th').at(-1)!.text()).toBe('Output')
    const btns = w.findAll('button')
    expect(btns).toHaveLength(4)
    await btns[3]!.trigger('click')
    expect(w.props('modelValue')).toEqual([false, false, false, true])
    expect(w.findAll('button')[3]!.attributes('aria-pressed')).toBe('true')
    ;(btns[0]!.element as HTMLElement).focus()
    await btns[0]!.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(btns[1]!.element)
    await btns[1]!.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(btns[3]!.element)
    w.unmount()
  })

  it('checks answers against the expression', async () => {
    const w = mount(MTruthTable, { props: { expression: 'a or b', editable: true, check: true, modelValue: [false, true, false, true] } })
    expect(w.findAll('button').map((b) => b.attributes('data-verdict'))).toEqual(['correct', 'correct', 'wrong', 'correct'])
  })

  it('reports a broken expression', async () => {
    const w = mount(MTruthTable, { props: { expression: 'p and' } })
    await nextTick()
    expect(w.find('[role=alert]').exists()).toBe(true)
    expect(w.emitted('error')![0]![0]).toBeTruthy()
    await w.setProps({ expression: 'p' })
    expect(w.emitted('error')!.at(-1)![0]).toBeNull()
  })

  it('emits row-click with the row', async () => {
    const w = mount(MTruthTable, { props: { expression: 'p' } })
    await w.findAll('tbody tr')[1]!.trigger('click')
    expect(w.emitted('row-click')![0]).toEqual([1, { values: [true], result: true }])
  })
})
