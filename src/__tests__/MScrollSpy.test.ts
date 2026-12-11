import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MScrollSpy from '../components/MScrollSpy.vue'

const frame = () => new Promise((r) => setTimeout(r, 32))

// A 400px scroll box whose children get layout from their data-top (content coordinates)
function makeBox(html: string, total = 2400) {
  const root = document.createElement('div')
  root.style.overflowY = 'auto'
  root.innerHTML = html
  let y = 0
  Object.defineProperty(root, 'scrollTop', { get: () => y, set: (v: number) => { y = v }, configurable: true })
  Object.defineProperty(root, 'clientHeight', { value: 400, configurable: true })
  Object.defineProperty(root, 'scrollHeight', { value: total, configurable: true })
  root.getBoundingClientRect = () => ({ top: 0, bottom: 400, left: 0, right: 300, width: 300, height: 400, x: 0, y: 0, toJSON() {} })
  root.querySelectorAll<HTMLElement>('[data-top]').forEach((el) => {
    const top = Number(el.dataset.top)
    el.getBoundingClientRect = () => ({ top: top - y, bottom: top - y + 40, left: 0, right: 300, width: 300, height: 40, x: 0, y: top - y, toJSON() {} })
  })
  root.scrollTo = vi.fn() as unknown as typeof root.scrollTo
  document.body.appendChild(root)
  return {
    root,
    async scroll(to: number) {
      y = to
      root.dispatchEvent(new Event('scroll'))
      await frame()
    },
  }
}

let wrapper: VueWrapper | undefined
beforeEach(() => {
  // No IntersectionObserver: the scroll fallback drives the spy, and springs snap
  vi.stubGlobal('IntersectionObserver', undefined)
  document.documentElement.dataset.m3Motion = 'reduce'
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.unstubAllGlobals()
  delete document.documentElement.dataset.m3Motion
  document.body.innerHTML = ''
})

const items = [
  { id: 'intro', label: 'Intro' },
  { id: 'usage', label: 'Usage', icon: 'code' },
  { id: 'props', label: 'Props', level: 2 },
]
const article = '<h2 id="intro" data-top="0">Intro</h2><h2 id="usage" data-top="600">Usage</h2><h3 id="props" data-top="1200">Props</h3>'

describe('MScrollSpy', () => {
  it('renders a nav of links with aria-current on the section in view', async () => {
    const box = makeBox(article)
    wrapper = mount(MScrollSpy, { props: { items }, attachTo: document.body })
    await nextTick()
    await frame()
    const nav = wrapper.get('nav')
    expect(nav.attributes('aria-label')).toBe('On this page')
    const links = wrapper.findAll('a')
    expect(links.map((a) => a.attributes('href'))).toEqual(['#intro', '#usage', '#props'])
    expect(links[0]!.attributes('aria-current')).toBe('location')
    await box.scroll(650)
    expect(links[0]!.attributes('aria-current')).toBeUndefined()
    expect(links[1]!.attributes('aria-current')).toBe('location')
    expect(wrapper.emitted('update:active')!.at(-1)).toEqual(['usage'])
    // Level indents the vertical list
    expect(links[2]!.attributes('style')).toContain('padding-inline-start: 28px')
    expect(links[1]!.html()).toContain('code')
  })

  it('scrolls to a section on click and marks it at once', async () => {
    const box = makeBox(article)
    wrapper = mount(MScrollSpy, { props: { items, offset: 16 }, attachTo: document.body })
    await nextTick()
    await wrapper.findAll('a')[2]!.trigger('click', { button: 0 })
    expect(box.root.scrollTo).toHaveBeenCalledWith({ top: 1184, behavior: 'auto' })
    expect(wrapper.findAll('a')[2]!.attributes('aria-current')).toBe('location')
  })

  it('leaves a modified click to the browser', async () => {
    const box = makeBox(article)
    wrapper = mount(MScrollSpy, { props: { items }, attachTo: document.body })
    await nextTick()
    await wrapper.findAll('a')[1]!.trigger('click', { button: 0, ctrlKey: true })
    expect(box.root.scrollTo).not.toHaveBeenCalled()
  })

  it('scrolls when v-model:active is set from outside', async () => {
    const box = makeBox(article)
    wrapper = mount(MScrollSpy, { props: { items, active: null }, attachTo: document.body })
    await nextTick()
    await wrapper.setProps({ active: 'usage' })
    expect(box.root.scrollTo).toHaveBeenCalledWith({ top: 600, behavior: 'auto' })
  })

  it('builds the items from headings, adding ids only where missing', async () => {
    makeBox(`
      <article id="doc">
        <h2 id="kept-id" data-top="0">Getting started</h2>
        <h3 data-top="300">Install the package</h3>
        <h2 data-top="600">Café &amp; Más</h2>
        <h2 data-top="900">Café &amp; Más</h2>
        <h4 data-top="950">Not collected</h4>
      </article>`)
    wrapper = mount(MScrollSpy, { props: { source: '#doc' }, attachTo: document.body })
    await nextTick()
    await frame()
    const hs = document.querySelectorAll('#doc h2, #doc h3')
    expect([...hs].map((h) => h.id)).toEqual(['kept-id', 'install-the-package', 'cafe-mas', 'cafe-mas-2'])
    expect(document.querySelector('#doc h4')!.id).toBe('')
    const links = wrapper.findAll('a')
    expect(links.map((a) => a.text())).toEqual(['Getting started', 'Install the package', 'Café & Más', 'Café & Más'])
    expect(links.map((a) => a.attributes('data-level'))).toEqual(['1', '2', '1', '1'])
  })

  it('picks headings with a custom selector', async () => {
    makeBox('<div id="doc"><h2 data-top="0">A</h2><h3 data-top="100">B</h3></div>')
    const source = document.getElementById('doc')!
    wrapper = mount(MScrollSpy, { props: { source, headings: 'h2' }, attachTo: document.body })
    await nextTick()
    expect(wrapper.findAll('a').map((a) => a.text())).toEqual(['A'])
  })

  it('renders custom item content through the slot', async () => {
    makeBox(article)
    wrapper = mount(MScrollSpy, {
      props: { items },
      slots: { item: `<template #item="{ item, index, active }"><b>{{ index }}:{{ item.label }}:{{ active }}</b></template>` },
      attachTo: document.body,
    })
    await nextTick()
    await frame()
    expect(wrapper.findAll('a b').map((b) => b.text())).toEqual(['0:Intro:true', '1:Usage:false', '2:Props:false'])
  })

  it('takes a label for the nav', () => {
    wrapper = mount(MScrollSpy, { props: { items, label: 'Contents' } })
    expect(wrapper.get('nav').attributes('aria-label')).toBe('Contents')
  })

  it('moves the indicator to the active link', async () => {
    const box = makeBox(article)
    wrapper = mount(MScrollSpy, { props: { items, variant: 'pill' }, attachTo: document.body })
    const links = wrapper.findAll('a').map((a) => a.element as HTMLElement)
    links.forEach((a, i) => {
      Object.defineProperty(a, 'offsetTop', { value: i * 40, configurable: true })
      Object.defineProperty(a, 'offsetHeight', { value: 40, configurable: true })
    })
    await nextTick()
    await box.scroll(1250)
    await nextTick()
    const ind = wrapper.get('span[aria-hidden="true"]').element as HTMLElement
    expect(ind.classList.contains('bg-secondary-container')).toBe(true)
    expect(ind.style.transform).toBe('translateY(80px)')
    expect(ind.style.height).toBe('40px')
    expect(ind.style.opacity).toBe('1')
  })

  it('horizontal: scrolls the row to keep the active chip in view', async () => {
    const box = makeBox(article)
    wrapper = mount(MScrollSpy, { props: { items, orientation: 'horizontal' }, attachTo: document.body })
    const row = wrapper.get('nav > div').element as HTMLElement
    row.getBoundingClientRect = () => ({ top: 0, bottom: 48, left: 0, right: 200, width: 200, height: 48, x: 0, y: 0, toJSON() {} })
    const scrollBy = vi.fn()
    row.scrollBy = scrollBy as unknown as typeof row.scrollBy
    const links = wrapper.findAll('a').map((a) => a.element as HTMLElement)
    // Chips 120px wide with 8px gaps: the third one sits past the row's end
    links.forEach((a, i) => {
      a.getBoundingClientRect = () => ({ top: 8, bottom: 40, left: i * 128, right: i * 128 + 120, width: 120, height: 32, x: i * 128, y: 8, toJSON() {} })
    })
    expect(wrapper.get('ul').classes()).toContain('flex-row')
    await box.scroll(1250)
    await nextTick()
    // Centered: chip center 316, row center 100
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 216, behavior: 'auto' })
    scrollBy.mockClear()
    // Back to the first chip, which touches the row's start edge (inside the 16px margin): centered, moving back
    await box.scroll(0)
    await nextTick()
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -40, behavior: 'auto' })
  })
})
