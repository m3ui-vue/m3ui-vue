import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MCalculator from '../components/MCalculator.vue'
import { displayTokens, evaluateCalc, pressToken, tokensToSource, type CalcToken } from '../composables/_calcEngine'

const tk = (...vs: string[]): CalcToken[] => vs.map((v) => ({ v }))

describe('calculator engine', () => {
  it('evaluates with precedence, percent and auto-closed parentheses', () => {
    expect(evaluateCalc(tk('2', '+', '3', '*', '4'))).toBe(14)
    expect(evaluateCalc(tk('(', '2', '+', '3'))).toBe(5)
    expect(evaluateCalc(tk('5', '0', '%'))).toBe(0.5)
    expect(evaluateCalc(tk('2', '^', '1', '0'))).toBe(1024)
    expect(evaluateCalc(tk('5', '!'))).toBe(120)
    expect(tokensToSource(tk('sqrt(', '2'))).toBe('sqrt(2)')
  })

  it('works in degrees exactly, or in radians', () => {
    expect(evaluateCalc(tk('sin(', '3', '0'))).toBe(0.5)
    expect(evaluateCalc(tk('sin(', '1', '8', '0'))).toBe(0)
    expect(evaluateCalc(tk('cos(', '9', '0'))).toBe(0)
    expect(evaluateCalc(tk('tan(', '4', '5'))).toBe(1)
    expect(evaluateCalc(tk('tan(', '9', '0'))).toBeNaN()
    expect(evaluateCalc(tk('asin(', '1'))).toBe(90)
    expect(evaluateCalc(tk('sin(', 'pi'), { angle: 'rad' })).toBe(0)
    expect(evaluateCalc(tk('cos(', 'pi'), { angle: 'rad' })).toBe(-1)
  })

  it('uses Ans, and gives NaN for errors', () => {
    expect(evaluateCalc(tk('Ans', '*', '2'), { ans: 21 })).toBe(42)
    expect(evaluateCalc(tk('1', '/', '0'))).toBeNaN()
    expect(evaluateCalc(tk('2', '+'))).toBeNaN()
    expect(evaluateCalc([])).toBeNaN()
  })

  it('replaces doubled operators and keeps one decimal point per number', () => {
    expect(pressToken(tk('2', '+'), { v: '*' }).map((t) => t.v)).toEqual(['2', '*'])
    expect(pressToken(tk('2', '*'), { v: '-' }).map((t) => t.v)).toEqual(['2', '*', '-'])
    expect(pressToken(tk('1', '.', '5'), { v: '.' }).map((t) => t.v)).toEqual(['1', '.', '5'])
    expect(pressToken(tk('2', '+'), { v: '.' }).map((t) => t.v)).toEqual(['2', '+', '0', '.'])
    expect(displayTokens(tk('2', '*', 'pi', '-', '1', '.', '5'), ',')).toBe('2×π−1,5')
  })
})

const keyOf = (w: VueWrapper, k: string) => w.find(`[data-key="${k}"]`)
async function tap(w: VueWrapper, ...keys: string[]) {
  for (const k of keys) await keyOf(w, k).trigger('click')
}

afterEach(() => { document.body.innerHTML = '' })

describe('MCalculator', () => {
  it('types, previews and evaluates, keeping a history', async () => {
    const w = mount(MCalculator, { props: { locale: 'en' } })
    await tap(w, '2', '+', '3', '*')
    expect(w.find('[data-expression]').text()).toBe('2+3×')
    await tap(w, '4')
    expect(w.find('[data-preview]').text()).toBe('14')
    await tap(w, '=')
    expect(w.find('[data-result]').text()).toBe('= 14')
    expect(w.emitted('evaluate')![0]).toEqual(['2+3×4', 14])
    expect(w.emitted('update:history')![0]![0]).toEqual([{ expression: '2+3×4', result: 14 }])
  })

  it('continues from the result with an operator, starts over with a digit', async () => {
    const w = mount(MCalculator, { props: { locale: 'en' } })
    await tap(w, '6', '*', '7', '=', '+', '1', '=')
    expect(w.find('[data-result]').text()).toBe('= 43')
    await tap(w, '9')
    expect(w.find('[data-expression]').text()).toBe('9')
    await tap(w, '+', 'Ans', '=')
    expect(w.find('[data-result]').text()).toBe('= 52')
  })

  it('shows an error for an expression without a value', async () => {
    const w = mount(MCalculator, { props: { locale: 'en' } })
    await tap(w, '1', '/', '0', '=')
    expect(w.find('[data-result]').text()).toBe('Error')
  })

  it('switches degrees and radians, and 2nd gives the inverse functions', async () => {
    const w = mount(MCalculator, { props: { locale: 'en', angle: 'deg' } })
    await tap(w, 'sin(', '3', '0', ')', '=')
    expect(w.find('[data-result]').text()).toBe('= 0.5')
    await tap(w, 'angle')
    expect(w.emitted('update:angle')![0]).toEqual(['rad'])
    expect(w.find('[data-angle]').text()).toBe('RAD')
    await tap(w, '2nd')
    expect(keyOf(w, 'asin(').exists()).toBe(true)
    expect(keyOf(w, 'sin(').exists()).toBe(false)
    await tap(w, 'asin(', '1', '=')
    expect(w.find('[data-result]').text()).toBe('= 1.57079632679')
  })

  it('memory keys add, subtract, recall and clear', async () => {
    const w = mount(MCalculator, { props: { locale: 'en' } })
    await tap(w, '5', '=', 'm+', '2', '=', 'm-')
    expect(w.find('[data-memory]').exists()).toBe(true)
    await tap(w, 'mr')
    expect(w.find('[data-expression]').text()).toBe('3')
    await tap(w, 'mc')
    expect(w.find('[data-memory]').exists()).toBe(false)
  })

  it('± negates the number being typed, and backspace removes whole keys', async () => {
    const w = mount(MCalculator, { props: { locale: 'en' } })
    await tap(w, '5', '-', '3', 'negate')
    expect(w.find('[data-expression]').text()).toBe('5−(−3')
    await tap(w, '=')
    expect(w.find('[data-result]').text()).toBe('= 8')
    await tap(w, 'AC', 'sqrt(')
    expect(w.find('[data-expression]').text()).toBe('√(')
    await w.find('[aria-label=Delete]').trigger('click')
    expect(w.find('[data-expression]').text()).toBe('0')
  })

  it('takes the keyboard and pasted expressions', async () => {
    const w = mount(MCalculator, { props: { locale: 'en' }, attachTo: document.body })
    const root = w.find('.m3-calculator')
    for (const key of ['1', '2', '/', '4', 'Enter']) await root.trigger('keydown', { key })
    expect(w.find('[data-result]').text()).toBe('= 3')
    await root.trigger('keydown', { key: 'Escape' })
    expect(w.find('[data-expression]').text()).toBe('0')
    const paste = new Event('paste', { bubbles: true }) as ClipboardEvent
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => '2 × (3 + 4)' } })
    root.element.dispatchEvent(paste)
    await root.trigger('keydown', { key: '=' })
    expect(w.find('[data-result]').text()).toBe('= 14')
  })

  it('uses the language for numbers', async () => {
    const w = mount(MCalculator, { props: { locale: 'de' } })
    expect(keyOf(w, 'decimal').text()).toBe(',')
    await tap(w, '1', 'decimal', '5', '*', '1', '0', '0', '0', '=')
    expect(w.find('[data-result]').text()).toBe('= 1.500')
  })

  it('reuses a history entry and can clear the history', async () => {
    const w = mount(MCalculator, { props: { locale: 'en', history: [{ expression: '6×7', result: 42 }] } })
    await w.find('[data-entry]').trigger('click')
    expect(w.find('[data-expression]').text()).toBe('42')
    await w.findAll('[data-history-panel] button').find((b) => b.text() === 'Clear history')!.trigger('click')
    expect(w.emitted('update:history')!.at(-1)).toEqual([[]])
  })

  it('basic mode drops the scientific and memory keys', () => {
    const w = mount(MCalculator, { props: { scientific: false, memory: false } })
    expect(keyOf(w, 'sin(').exists()).toBe(false)
    expect(keyOf(w, 'mc').exists()).toBe(false)
    expect(keyOf(w, '=').exists()).toBe(true)
  })
})
