import { describe, expect, it, vi } from 'vitest'

// katex.render refuses quirks mode, checked as katex loads; happy-dom's document has no compatMode at all
vi.hoisted(() => Object.defineProperty(Object.getPrototypeOf(document), 'compatMode', { get: () => 'CSS1Compat', configurable: true }))

import { mount } from '@vue/test-utils'
import { defineComponent, nextTick } from 'vue'
import { exprKeyGroups, texKeyGroups } from '../components/MMathField.vue'
import { evaluateMath, mathVariables, parseMath } from '../composables/mathExpr'
import { vMath } from '../directives/vMath'

const exprKeys = exprKeyGroups.flatMap((g) => g.keys)
const texKeys = texKeyGroups.flatMap((g) => g.keys)

describe('MMathField key groups', () => {
  it('every key types something, its caret landing inside what it typed', () => {
    for (const key of [...exprKeys, ...texKeys]) {
      expect(key.insert.length).toBeGreaterThan(0)
      expect(key.caretBack ?? 0).toBeGreaterThanOrEqual(0)
      expect(key.caretBack ?? 0).toBeLessThanOrEqual(key.insert.length)
    }
  })

  it('expr function keys put the caret in the first argument and parse once it is filled', () => {
    for (const key of exprKeys.filter((k) => /\(.*\)$/.test(k.insert))) {
      const at = key.insert.length - (key.caretBack ?? 0)
      expect(key.insert[at - 1], key.label).toBe('(')
      const filled = key.insert.replace('()', '(0.5)').replace('(, )', '(8, 3)')
      expect(() => parseMath(filled), key.label).not.toThrow()
      expect(Number.isFinite(evaluateMath(filled)), key.label).toBe(true)
    }
  })

  it('expr operator keys join two numbers', () => {
    for (const key of exprKeys.filter((k) => /^[-+*/^]/.test(k.insert))) {
      expect(() => parseMath(`3${key.insert}${key.insert === '^2' ? '' : '2'}`), key.label).not.toThrow()
    }
    expect(evaluateMath('3!')).toBe(6)
  })

  it('greek letter keys type one symbol each (a variable, or a constant like tau), never a product of letters', () => {
    for (const key of exprKeyGroups.find((g) => g.label === 'αβγ')!.keys) {
      expect(() => parseMath(`2${key.insert}`), key.insert).not.toThrow()
      expect(parseMath(key.insert), key.insert).toMatchObject({ type: 'sym', name: key.insert })
    }
    // gamma is also Γ(x): with an argument it's still the function
    expect(evaluateMath('gamma(5)')).toBeCloseTo(24)
    expect(mathVariables(parseMath('2gamma + 1'))).toEqual(['gamma'])
  })

  it('TeX keys with a caret put it inside a group to fill', () => {
    for (const key of texKeys.filter((k) => k.caretBack)) {
      const at = key.insert.length - key.caretBack!
      // In a group to fill, or (bmatrix) in the environment's body
      expect('{[( }'.includes(key.insert[at - 1]!), key.label).toBe(true)
    }
  })
})

describe('v-math', () => {
  it('typesets the TeX given, or the element\'s own text', async () => {
    const Comp = defineComponent({
      props: { tex: String },
      directives: { math: vMath },
      template: '<div><span class="given" v-math="tex" /><span class="own" v-math>x^2</span><p class="block" v-math.display="\'a+b\'" /></div>',
    })
    const c = mount(Comp, { props: { tex: '\\frac{1}{2}' } })
    expect(c.find('.given .katex').exists()).toBe(true)
    expect(c.find('.own .katex').exists()).toBe(true)
    expect(c.find('.own').text()).toContain('x')
    expect(c.find('.block .katex-display').exists()).toBe(true)
    await c.setProps({ tex: '\\sqrt{2}' })
    await nextTick()
    expect(c.find('.given .katex').html()).toContain('sqrt')
  })

  it('a formula that does not parse stays as text, the error as its title; fixing it clears the mark', async () => {
    const Comp = defineComponent({ props: { tex: String }, directives: { math: vMath }, template: '<span v-math="tex" />' })
    const c = mount(Comp, { props: { tex: '\\frac{1' } })
    expect(c.text()).toBe('\\frac{1')
    expect(c.attributes('data-math-error')).toBe('')
    expect(c.attributes('title')).toBeTruthy()
    await c.setProps({ tex: '\\frac{1}{2}' })
    expect(c.attributes('data-math-error')).toBeUndefined()
    expect(c.attributes('title')).toBeUndefined()
  })

  it('takes macros', () => {
    const Comp = defineComponent({ directives: { math: vMath }, template: '<span v-math="{ tex: \'\\\\RR\', macros: { \'\\\\RR\': \'\\\\mathbb{R}\' } }" />' })
    const c = mount(Comp)
    expect(c.attributes('data-math-error')).toBeUndefined()
    expect(c.find('.katex').exists()).toBe(true)
  })
})
