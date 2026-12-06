import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MList from '../components/MList.vue'

const paddings = (cls: string[]) => cls.filter((c) => /^p[xy]?-/.test(c))

describe('MList flush', () => {
  it('keeps its outer padding by default', () => {
    expect(paddings(mount(MList).classes())).toEqual(['py-2'])
    expect(paddings(mount(MList, { props: { segmented: true } }).classes())).toEqual(['p-2'])
    expect(paddings(mount(MList, { props: { nav: true } }).classes())).toEqual(['px-3', 'py-2'])
  })

  it('drops all of it with flush, keeping the gap between segmented items', () => {
    for (const props of [{}, { segmented: true }, { nav: true }]) {
      expect(paddings(mount(MList, { props: { ...props, flush: true } }).classes())).toEqual([])
    }
    expect(mount(MList, { props: { segmented: true, flush: true } }).classes()).toContain('gap-0.5')
  })
})
