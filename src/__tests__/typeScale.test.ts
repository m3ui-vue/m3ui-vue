import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import MStepper from '../components/MStepper.vue'

// TypeScaleTokens.kt (androidx compose/material3 tokens, VERSION 41.1.19), sp → rem at 16px.
// Weights from TypefaceTokens: WeightRegular = 400, WeightMedium = 500, WeightBold = 700.
// [size sp, line height sp, weight, tracking sp]
const SCALE: Record<string, [number, number, number, number]> = {
  'display-large': [57, 64, 400, -0.25],
  'display-medium': [45, 52, 400, 0],
  'display-small': [36, 44, 400, 0],
  'headline-large': [32, 40, 400, 0],
  'headline-medium': [28, 36, 400, 0],
  'headline-small': [24, 32, 400, 0],
  'title-large': [22, 28, 400, 0],
  'title-medium': [16, 24, 500, 0.15],
  'title-small': [14, 20, 500, 0.1],
  'body-large': [16, 24, 400, 0.5],
  'body-medium': [14, 20, 400, 0.25],
  'body-small': [12, 16, 400, 0.4],
  'label-large': [14, 20, 500, 0.1],
  'label-medium': [12, 16, 500, 0.5],
  'label-small': [11, 16, 500, 0.5],
  'display-large-emphasized': [57, 64, 500, -0.25],
  'display-medium-emphasized': [45, 52, 500, 0],
  'display-small-emphasized': [36, 44, 500, 0],
  'headline-large-emphasized': [32, 40, 500, 0],
  'headline-medium-emphasized': [28, 36, 500, 0],
  'headline-small-emphasized': [24, 32, 500, 0],
  'title-large-emphasized': [22, 28, 500, 0],
  'title-medium-emphasized': [16, 24, 700, 0.15],
  'title-small-emphasized': [14, 20, 700, 0.1],
  'body-large-emphasized': [16, 24, 500, 0.5],
  'body-medium-emphasized': [14, 20, 500, 0.25],
  'body-small-emphasized': [12, 16, 500, 0.4],
  'label-large-emphasized': [14, 20, 700, 0.1],
  'label-medium-emphasized': [12, 16, 700, 0.5],
  'label-small-emphasized': [11, 16, 700, 0.5],
}

const css = readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8')

function token(name: string): string | undefined {
  const m = css.match(new RegExp(`^\\s*--text-${name}:\\s*([^;]+);`, 'm'))
  return m?.[1].trim()
}
const rem = (v: string | undefined) => (v === '0' ? 0 : v?.endsWith('rem') ? parseFloat(v) * 16 : NaN)

describe('type scale in theme.css', () => {
  for (const [role, [size, lineHeight, weight, tracking]] of Object.entries(SCALE)) {
    it(`text-${role} matches TypeScaleTokens`, () => {
      expect(rem(token(role))).toBeCloseTo(size, 5)
      expect(rem(token(`${role}--line-height`))).toBeCloseTo(lineHeight, 5)
      expect(Number(token(`${role}--font-weight`))).toBe(weight)
      expect(rem(token(`${role}--letter-spacing`))).toBeCloseTo(tracking, 5)
    })
  }
})

describe('weight cues that predate the role weights', () => {
  // label-large is Medium now, so a step that wasn't emphasized has to ask for 400 itself
  it('MStepper keeps inactive and error labels at regular weight', () => {
    const w = mount(MStepper, {
      props: { modelValue: 1, steps: [{ label: 'A' }, { label: 'B' }, { label: 'C' }, { label: 'D', error: true }] },
    })
    const labels = w.findAll('span.text-label-large')
    expect(labels.map((l) => l.text())).toEqual(['A', 'B', 'C', 'D'])
    expect(labels[0].classes()).toContain('font-medium')
    expect(labels[1].classes()).toContain('font-medium')
    expect(labels[2].classes()).toContain('font-normal')
    expect(labels[3].classes()).toContain('font-normal')
  })
})
