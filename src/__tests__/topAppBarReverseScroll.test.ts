import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTopAppBar from '../components/MTopAppBar.vue'

// A chat: the list is column-reverse (scrollTop 0 at its bottom, negative toward older messages) and the bar sits
// above it, outside the scrolling element (Compose's EnterAlwaysTopAppBarWithReverseScrolling in a Scaffold)
afterEach(() => { document.body.innerHTML = '' })

function chat(props: Record<string, unknown> = {}, reversed = true) {
  const list = document.createElement('div')
  list.style.display = 'flex'
  if (reversed) list.style.flexDirection = 'column-reverse'
  document.body.appendChild(list)
  const w = mount(MTopAppBar, { props: { title: 'Chat', scrollBehavior: 'enter-always', scrollTarget: list, ...props }, attachTo: document.body })
  const to = (y: number) => {
    Object.defineProperty(list, 'scrollTop', { configurable: true, value: y })
    list.dispatchEvent(new Event('scroll'))
  }
  return { w, header: w.find('header').element as HTMLElement, to }
}

describe('MTopAppBar with a reversed list', () => {
  it('scrolled color away from the start; hides on a finger moving up, shows on one moving down', async () => {
    const { w, header, to } = chat()
    to(-200) // toward older messages: the finger moves down, the bar stays
    await nextTick()
    expect(w.find('header').element.className).toContain('m3-app-bar-scrolled-container')
    expect(header.style.height).toBe('')
    to(-170) // back toward the newest: the finger moves up, the bar hides by as much
    expect(header.style.height).toBe('34px')
    to(-190)
    expect(header.style.height).toBe('54px')
    to(0)
    await nextTick()
    expect(w.find('header').element.className).toContain('bg-[var(--m3-app-bar-container')
    w.unmount()
  })
})

describe('MTopAppBar with a reversed list: the room', () => {
  it('the list takes the hidden bar room (no margin), a normal list beside the bar is padded by it', () => {
    const { header, to } = chat()
    to(-200)
    to(-170)
    expect(header.style.height).toBe('34px')
    expect(header.style.marginBottom).toBe('')
    // Chrome's scroll anchoring would answer the list growing by moving scrollTop, and the bar again
    expect((document.querySelector('[style*="column-reverse"]') as HTMLElement).style.overflowAnchor).toBe('none')
    document.body.innerHTML = ''
    const n = chat({}, false)
    n.to(30)
    // The bar sits outside the list (beside it): no sticky margin, the list is padded by what the bar hid
    expect(n.header.style.marginBottom).toBe('')
    expect((document.querySelector('div[style*="display: flex"], div[style*="display:flex"]') as HTMLElement).style.paddingTop).toBe('30px')
  })
})
