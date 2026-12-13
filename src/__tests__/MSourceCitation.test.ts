import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MSourceCitation from '../components/MSourceCitation.vue'
import MSourceList from '../components/MSourceList.vue'
import MCitedText from '../components/MCitedText.vue'
import { splitCitations } from '../composables/_aiKit'

const sources = [
  { title: 'Color roles', url: 'https://www.m3.material.io/styles/color/roles', snippet: 'Color roles are like the numbers in a paint-by-number canvas.' },
  { title: 'Vue reactivity', url: 'https://vuejs.org/guide/essentials/reactivity-fundamentals.html', site: 'Vue docs' },
]

afterEach(() => {
  document.body.innerHTML = ''
})

describe('splitCitations', () => {
  it('splits single and grouped markers', () => {
    expect(splitCitations('A [1] and B [2, 3].')).toEqual([
      { type: 'text', text: 'A ' },
      { type: 'cite', refs: [1] },
      { type: 'text', text: ' and B ' },
      { type: 'cite', refs: [2, 3] },
      { type: 'text', text: '.' },
    ])
    expect(splitCitations('not yet [1')).toEqual([{ type: 'text', text: 'not yet [1' }])
  })
})

describe('MSourceCitation', () => {
  it('labels the marker and opens a preview card on tap', async () => {
    const w = mount(MSourceCitation, { props: { source: sources[0]!, index: 1 }, attachTo: document.body })
    const btn = w.find('button')
    expect(btn.text()).toBe('1')
    expect(btn.attributes('aria-label')).toBe('Source 1: Color roles')
    await btn.trigger('click')
    await nextTick()
    const tip = document.body.querySelector('[role="tooltip"]')!
    expect(tip.textContent).toContain('m3.material.io')
    expect(tip.textContent).toContain('paint-by-number')
    expect(tip.querySelector('a')!.getAttribute('href')).toBe(sources[0]!.url)
    w.unmount()
  })

  it('chip variant shows the site name', () => {
    const w = mount(MSourceCitation, { props: { source: sources[1]!, index: 2, variant: 'chip' } })
    expect(w.find('button').text()).toContain('Vue docs')
  })
})

describe('MCitedText', () => {
  it('turns markers into citations, keeps unknown numbers as text, splits paragraphs', () => {
    const w = mount(MCitedText, { props: { text: 'First [1].\n\nSecond [2][9].', sources } })
    expect(w.findAll('p')).toHaveLength(2)
    expect(w.findAll('button').map((b) => b.text())).toEqual(['1', '2'])
    expect(w.text()).toContain('[9]')
  })

  it('reports the hovered marker', async () => {
    const w = mount(MCitedText, { props: { text: 'See [2].', sources } })
    await w.find('.m3-source-citation').trigger('pointerenter')
    expect(w.emitted('update:highlight')![0]).toEqual([2])
  })
})

describe('MSourceList', () => {
  it('numbers the sources and highlights one', () => {
    const w = mount(MSourceList, { props: { sources, highlight: 2 } })
    expect(w.text()).toContain('Sources · 2')
    const links = w.findAll('a')
    expect(links[0]!.text()).toContain('m3.material.io')
    expect(links[1]!.attributes('data-highlight')).toBe('true')
  })
})
