import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import MTopAppBar from '../components/MTopAppBar.vue'

// Compose's TwoRowsTopAppBar: collapsedHeight / expandedHeight, and title(expanded) for each row
afterEach(() => { document.body.innerHTML = '' })

describe('MTopAppBar custom heights and title(expanded)', () => {
  it('sizes the rows from collapsedHeight / expandedHeight, and collapses by their difference', () => {
    const s = document.createElement('div')
    document.body.appendChild(s)
    const w = mount(MTopAppBar, { props: { title: 'Inbox', variant: 'large', collapsedHeight: 56, expandedHeight: 200, scrollBehavior: 'exit-until-collapsed', scrollTarget: s }, attachTo: document.body })
    const header = w.find('header').element as HTMLElement
    expect((header.firstElementChild as HTMLElement).style.height).toBe('56px')
    expect((w.find('.items-end').element as HTMLElement).style.height).toBe('144px')
    s.scrollTop = 500
    s.dispatchEvent(new Event('scroll'))
    expect(header.style.height).toBe('56px')
    w.unmount()
  })

  it('a single-row bar takes expandedHeight', () => {
    const w = mount(MTopAppBar, { props: { title: 'Inbox', expandedHeight: 72 }, attachTo: document.body })
    expect((w.find('header').element.firstElementChild as HTMLElement).style.height).toBe('72px')
    w.unmount()
  })

  it('#title and #subtitle get expanded: true in the big row, false in the small one', () => {
    const w = mount(MTopAppBar, {
      props: { variant: 'medium', flexible: true },
      slots: {
        title: ({ expanded }: { expanded: boolean }) => h('span', { class: 't' }, expanded ? 'Inbox, all accounts' : 'Inbox'),
        subtitle: ({ expanded }: { expanded: boolean }) => h('span', { class: 's' }, expanded ? '3 unread of 240' : '3 unread'),
      },
      attachTo: document.body,
    })
    expect(w.findAll('.t').map((x) => x.text())).toEqual(['Inbox', 'Inbox, all accounts'])
    expect(w.findAll('.s').map((x) => x.text())).toEqual(['3 unread', '3 unread of 240'])
    w.unmount()
  })
})
