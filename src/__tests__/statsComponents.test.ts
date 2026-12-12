import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MStatsSummary from '../components/MStatsSummary.vue'
import MHistogram from '../components/MHistogram.vue'
import MBoxPlot from '../components/MBoxPlot.vue'
import { M3_LOCALE_KEY } from '../composables/useLocale'
import { esLocale } from '../locales'

// happy-dom has no layout: give every element a 400×200 box
const size = { clientWidth: 400, clientHeight: 200 }
const saved: Record<string, PropertyDescriptor | undefined> = {}
beforeAll(() => {
  for (const [key, value] of Object.entries(size)) {
    saved[key] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)
    Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get: () => value })
  }
})
afterAll(() => {
  for (const key of Object.keys(size)) if (saved[key]) Object.defineProperty(HTMLElement.prototype, key, saved[key]!)
})

let wrapper: VueWrapper<any> | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

const sample = [2, 4, 4, 4, 5, 5, 7, 9]

describe('MStatsSummary', () => {
  it('lists the default statistics as a description list', () => {
    wrapper = mount(MStatsSummary, { props: { data: sample } })
    expect(wrapper.element.tagName).toBe('DL')
    const keys = wrapper.findAll('[data-stat]').map((d) => d.attributes('data-stat'))
    expect(keys).toEqual(['n', 'mean', 'median', 'mode', 'sd', 'min', 'q1', 'q3', 'max'])
    const text = (k: string) => wrapper!.find(`[data-stat="${k}"] dd`).text()
    expect(wrapper.find('[data-stat="mean"] dt').text()).toBe('Mean')
    expect(text('n')).toBe('8')
    expect(text('median')).toBe('4.5')
    expect(text('mode')).toBe('4')
    expect(text('sd')).toBe('2.14')
  })

  it('formats with Intl in the given language, picks statistics and labels', () => {
    wrapper = mount(MStatsSummary, {
      props: { data: [1000.5, 2000.25], stats: ['sum', 'iqr'], format: { style: 'currency', currency: 'EUR' }, locale: 'de-DE', labels: { iqr: 'Spread' } },
    })
    expect(wrapper.find('[data-stat="sum"] dd').text()).toMatch(/^3\.000,75\s€$/)
    expect(wrapper.find('[data-stat="iqr"] dt').text()).toBe('Spread')
  })

  it('says when there is no mode, in the app\'s language', () => {
    wrapper = mount(MStatsSummary, {
      props: { data: [1, 2, 3], stats: ['mode'] },
      global: { provide: { [M3_LOCALE_KEY as symbol]: esLocale } },
    })
    expect(wrapper.find('dt').text()).toBe('Moda')
    expect(wrapper.find('dd').text()).toBe('Ninguna')
  })

  it('lets a slot draw a statistic', () => {
    wrapper = mount(MStatsSummary, {
      props: { data: sample, stats: ['max'], variant: 'list' },
      slots: { stat: `<template #stat="{ stat, text }"><b>{{ stat }}={{ text }}</b></template>` },
    })
    expect(wrapper.find('b').text()).toBe('max=9')
  })
})

describe('MHistogram', () => {
  it('draws one bar per bin and names itself', async () => {
    wrapper = mount(MHistogram, { props: { data: sample, bins: [0, 4, 8, 12], animate: false }, attachTo: document.body })
    await nextTick()
    expect(wrapper.attributes('role')).toBe('group')
    expect(wrapper.attributes('aria-label')).toBe('Histogram of 8 values')
    expect(wrapper.findAll('[data-histogram-bar]')).toHaveLength(3)
    const items = wrapper.findAll('li').map((l) => l.text())
    expect(items[0]).toBe('0 to 4: 1 (12.5%)')
    expect(items[1]).toBe('4 to 8: 6 (75%)')
  })

  it('makes the tallest bin the tallest bar', async () => {
    wrapper = mount(MHistogram, { props: { data: sample, bins: [0, 4, 8, 12], animate: false }, attachTo: document.body })
    await nextTick()
    const heights = wrapper.findAll('[data-histogram-bar]').map((b) => {
      const d = b.attributes('d')!
      const base = Number(/^M[\d.]+,([\d.]+)/.exec(d)![1])
      const top = Number(/Q[\d.]+,([\d.]+)/.exec(d)![1])
      return base - top
    })
    expect(Math.max(...heights)).toBe(heights[1])
    expect(heights[0]).toBeCloseTo(heights[1]! / 6, 0)
  })

  it('shows a bin with the keyboard and selects it with Enter', async () => {
    wrapper = mount(MHistogram, { props: { data: sample, bins: [0, 4, 8, 12], animate: false }, attachTo: document.body })
    await nextTick()
    expect(wrapper.attributes('tabindex')).toBe('0')
    await wrapper.trigger('keydown', { key: 'ArrowRight' })
    await wrapper.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('hover')!.at(-1)![1]).toBe(1)
    const tip = wrapper.find('[data-histogram-tooltip]')
    expect(tip.text()).toContain('4 – 8')
    expect(tip.text()).toContain('Count: 6')
    await wrapper.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('select')![0]![1]).toBe(1)
    await wrapper.trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('[data-histogram-tooltip]').exists()).toBe(false)
  })

  it('adds the normal curve and the mean and median markers', async () => {
    wrapper = mount(MHistogram, { props: { data: sample, normalCurve: true, showMean: true, showMedian: true, animate: false }, attachTo: document.body })
    await nextTick()
    expect(wrapper.find('[data-histogram-curve]').attributes('d')).toMatch(/^M/)
    expect(wrapper.find('[data-histogram-marker="mean"]').text()).toBe('Mean')
    expect(wrapper.find('[data-histogram-marker="median"]').exists()).toBe(true)
  })

  it('labels the value axis in percent', async () => {
    wrapper = mount(MHistogram, { props: { data: sample, bins: [0, 4, 8, 12], measure: 'percent', animate: false }, attachTo: document.body })
    await nextTick()
    expect(wrapper.find('svg').text()).toContain('%')
  })

  it('says when there is no data', () => {
    wrapper = mount(MHistogram, { props: { data: [] } })
    expect(wrapper.find('svg').text()).toBe('No data')
    expect(wrapper.attributes('tabindex')).toBeUndefined()
  })
})

describe('MBoxPlot', () => {
  const groups = [
    { label: 'A', data: [1, 2, 3, 4, 5, 6, 7, 8, 30] },
    { label: 'B', data: [3, 4, 5, 6, 7], color: 'tertiary' },
  ]

  it('draws a box per group with outliers and mean markers', async () => {
    wrapper = mount(MBoxPlot, { props: { data: groups, animate: false }, attachTo: document.body })
    await nextTick()
    expect(wrapper.findAll('[data-box]')).toHaveLength(2)
    expect(wrapper.findAll('[data-box-outlier]')).toHaveLength(1)
    expect(wrapper.findAll('[data-box-mean]')).toHaveLength(2)
    expect(wrapper.find('svg').text()).toContain('A')
    const items = wrapper.findAll('li').map((l) => l.text())
    expect(items[0]).toContain('A: Upper whisker 8')
    expect(items[0]).toContain('Outlier 30')
  })

  it('takes a plain array as one box, and can hide outliers and the mean', async () => {
    wrapper = mount(MBoxPlot, { props: { data: [1, 2, 3, 4, 100], showOutliers: false, showMean: false, animate: false }, attachTo: document.body })
    await nextTick()
    expect(wrapper.findAll('[data-box]')).toHaveLength(1)
    expect(wrapper.find('[data-box-outlier]').exists()).toBe(false)
    expect(wrapper.find('[data-box-mean]').exists()).toBe(false)
  })

  it('lies down when horizontal: the median line runs vertically', async () => {
    wrapper = mount(MBoxPlot, { props: { data: groups, orientation: 'horizontal', animate: false }, attachTo: document.body })
    await nextTick()
    const m = wrapper.find('[data-box-median]')
    expect(m.attributes('x1')).toBe(m.attributes('x2'))
    expect(m.attributes('y1')).not.toBe(m.attributes('y2'))
    await wrapper.trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.emitted('hover')![0]![1]).toBe(0)
    expect(wrapper.find('[data-box-tooltip]').text()).toContain('Median')
  })

  it('stretches the whiskers to the extremes with minmax', async () => {
    wrapper = mount(MBoxPlot, { props: { data: groups, whisker: 'minmax', animate: false }, attachTo: document.body })
    await nextTick()
    expect(wrapper.find('[data-box-outlier]').exists()).toBe(false)
    expect(wrapper.findAll('li')[0]!.text()).toContain('Upper whisker 30')
  })
})

describe('MHistogram markers', () => {
  it('leans close mean and median labels apart instead of printing them over each other', async () => {
    const { mount } = await import('@vue/test-utils')
    const { default: MHistogram } = await import('../components/MHistogram.vue')
    const data = [1, 2, 2, 3, 3, 3, 4, 4, 5]
    const w = mount(MHistogram, { props: { data, showMean: true, showMedian: true } })
    const anchors = w.findAll('[data-histogram-marker] text').map((t) => t.attributes('text-anchor')).sort()
    expect(anchors).toEqual(['end', 'start'])
  })
})
