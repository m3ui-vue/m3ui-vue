import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTopAppBar from '../components/MTopAppBar.vue'

// A list already scrolled when the bar mounts (restored position, a pre-scrolled state in Compose's samples): the
// bar starts in the state that scroll position gives, not the resting one
afterEach(() => { document.body.innerHTML = '' })

function preScrolled(y: number) {
  const list = document.createElement('div')
  document.body.appendChild(list)
  Object.defineProperty(list, 'scrollTop', { configurable: true, value: y })
  return list
}

describe('MTopAppBar over a pre-scrolled list', () => {
  it('pinned: the scrolled color from the start', async () => {
    const w = mount(MTopAppBar, { props: { title: 'Inbox', scrollBehavior: 'pinned', scrollTarget: preScrolled(300) }, attachTo: document.body })
    await nextTick()
    expect(w.find('header').element.className).toContain('m3-app-bar-scrolled-container')
    w.unmount()
  })

  it('exit-until-collapsed: already collapsed', () => {
    const w = mount(MTopAppBar, { props: { title: 'Inbox', variant: 'large', scrollBehavior: 'exit-until-collapsed', scrollTarget: preScrolled(300) }, attachTo: document.body })
    expect((w.find('header').element as HTMLElement).style.height).toBe('64px')
    expect((w.find('.items-end').element as HTMLElement).style.height).toBe('0px')
    w.unmount()
  })
})
