import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MTopAppBar from '../components/MTopAppBar.vue'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

function bar(props: Record<string, unknown>) {
  // Inside the element it follows, as a sticky bar is (one outside it is padded instead: 'outside its scroll')
  const host = document.createElement('div')
  const { attachOutside, ...rest } = props
  ;((!attachOutside && (props.scrollTarget as HTMLElement | undefined)) || document.body).appendChild(host)
  wrapper = mount(MTopAppBar, { props: { title: 'Inbox', ...rest }, attachTo: host })
  const bottomRow = () => wrapper!.find('.items-end').element as HTMLElement
  return { bar: wrapper.find('header').element as HTMLElement, bottomRow }
}

function scroller() {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return {
    el,
    to(y: number) {
      el.scrollTop = y
      el.dispatchEvent(new Event('scroll'))
    },
  }
}

describe('MTopAppBar', () => {
  it.each([
    [{ variant: 'medium' }, '48px'],
    [{ variant: 'large' }, '88px'],
    [{ variant: 'medium', flexible: true }, '48px'],
    [{ variant: 'medium', flexible: true, subtitle: 'Work' }, '72px'],
    [{ variant: 'large', flexible: true }, '56px'],
    [{ variant: 'large', flexible: true, subtitle: 'Work' }, '88px'],
  ])('sizes the title row of %o from the app bar tokens', (props, height) => {
    expect(bar(props).bottomRow().style.height).toBe(height)
  })

  it('uses the flexible title and subtitle styles', () => {
    bar({ variant: 'large', flexible: true, subtitle: 'Work' })
    expect(wrapper!.find('h1').classes()).toContain('text-display-small')
    expect(wrapper!.find('.items-end p').classes()).toContain('text-title-medium')
  })

  it('shows a subtitle under a small title', () => {
    bar({ subtitle: '3 unread' })
    expect(wrapper!.find('p').text()).toBe('3 unread')
    expect(wrapper!.find('p').classes()).toContain('text-label-medium')
  })

  it('collapses a medium bar with the content and swaps the titles (exit-until-collapsed)', async () => {
    const s = scroller()
    const { bar: el, bottomRow } = bar({ variant: 'medium', scrollBehavior: 'exit-until-collapsed', scrollTarget: s.el })
    expect(wrapper!.find('header').classes()).toContain('sticky')
    s.to(30)
    expect(el.style.height).toBe('82px')
    // The bottom margin keeps the expanded 112px in the layout
    expect(el.style.marginBottom).toBe('30px')
    expect(bottomRow().style.height).toBe('18px')
    s.to(200)
    expect(el.style.height).toBe('64px')
    const small = wrapper!.find('.min-w-0').element as HTMLElement
    const big = wrapper!.find('.items-end .min-w-0 .min-w-0').element as HTMLElement
    expect(small!.style.opacity).toBe('1')
    expect(big!.style.opacity).toBe('0')
    // Only back at the top does it expand again
    s.to(10)
    expect(el.style.height).toBe('102px')
  })

  it('hides a small bar while scrolling down and brings it back scrolling up (enter-always)', () => {
    const s = scroller()
    const { bar: el } = bar({ scrollBehavior: 'enter-always', scrollTarget: s.el })
    s.to(40)
    expect(el.style.height).toBe('24px')
    s.to(300)
    expect(el.style.height).toBe('0px')
    s.to(280)
    expect(el.style.height).toBe('20px')
  })

  it('keeps the navigation button a grandchild of the header (consumers select header > div > button)', () => {
    bar({ navigationIcon: 'menu' })
    expect(wrapper!.find('header > div > button').exists()).toBe(true)
  })

  it('takes the scrolled color when content moves under a pinned bar', async () => {
    const s = scroller()
    const { bar: el } = bar({ scrollBehavior: 'pinned', scrollTarget: s.el })
    expect(el.className).toContain('bg-[var(--m3-app-bar-container,var(--color-surface))]')
    s.to(5)
    await nextTick()
    expect(el.className).toContain('bg-[var(--m3-app-bar-scrolled-container,var(--color-surface-container))]')
    expect(el.style.height).toBe('')
  })
})

describe('MTopAppBar exit-until-collapsed with content that barely overflows', () => {
  function sized(scrollHeight: number, clientHeight: number) {
    const s = scroller()
    Object.defineProperty(s.el, 'scrollHeight', { configurable: true, get: () => scrollHeight })
    Object.defineProperty(s.el, 'clientHeight', { configurable: true, get: () => clientHeight })
    return s
  }

  it("stays expanded when the content can't scroll the whole collapse", () => {
    // A large bar collapses 152 → 64: 88px; the content only scrolls 50
    const s = sized(650, 600)
    const { bar: el } = bar({ variant: 'large', scrollBehavior: 'exit-until-collapsed', scrollTarget: s.el })
    s.to(40)
    expect(el.style.height).toBe('')
    expect(el.style.marginBottom).toBe('')
  })

  it('collapses as before when it can', () => {
    const s = sized(1200, 600)
    const { bar: el } = bar({ variant: 'large', scrollBehavior: 'exit-until-collapsed', scrollTarget: s.el })
    s.to(40)
    expect(el.style.height).toBe('112px')
  })
})

describe('MTopAppBar contentWidth', () => {
  it('caps the rows to a centered column while the bar spans the width; unset, nothing changes', async () => {
    const w = mount(MTopAppBar, { props: { title: 'Orders', variant: 'large', contentWidth: 1200 } })
    const header = w.find('header').element as HTMLElement
    expect(header.style.getPropertyValue('--m3-app-bar-content-width')).toBe('1200px')
    const rows = w.findAll('header > div')
    expect(rows).toHaveLength(2)
    for (const r of rows) expect(r.classes()).toEqual(expect.arrayContaining(['mx-auto', 'w-full', 'max-w-(--m3-app-bar-content-width)']))
    // A re-render keeps what write() set on the bar
    header.style.height = '90px'
    await w.setProps({ contentWidth: '80rem' })
    expect(header.style.getPropertyValue('--m3-app-bar-content-width')).toBe('80rem')
    expect(header.style.height).toBe('90px')
    await w.setProps({ contentWidth: undefined })
    expect(header.style.getPropertyValue('--m3-app-bar-content-width')).toBe('')
    expect(header.style.height).toBe('90px')
  })
})

describe('MTopAppBar long titles', () => {
  it("a two-row bar's title block can't grow past the row, so its title and subtitle truncate with an ellipsis", () => {
    const w = mount(MTopAppBar, { props: { variant: 'large', flexible: true, title: 'T', subtitle: 'A very long subtitle '.repeat(20) } })
    const block = w.find('[data-title-gap]').element.parentElement!
    expect(block.classList.contains('max-w-full')).toBe(true)
    expect(w.findAll('header > div:last-child .truncate')).toHaveLength(2)
  })

  it('outside its scroll element: not sticky, no negative margin, the element padded by what it collapsed', async () => {
    const s = scroller()
    s.el.style.paddingTop = '8px'
    // happy-dom resolves the inline padding; the scroll range doesn't change as the bar shrinks
    const { bar: el } = bar({ variant: 'medium', scrollBehavior: 'exit-until-collapsed', scrollTarget: s.el, attachOutside: true })
    await nextTick()
    expect(wrapper!.find('header').classes()).not.toContain('sticky')
    expect(s.el.style.overflowAnchor).toBe('none')
    s.to(30)
    expect(el.style.height).toBe('82px')
    expect(el.style.marginBottom).toBe('')
    expect(s.el.style.paddingTop).toBe('38px')
    s.to(0)
    expect(s.el.style.paddingTop).toBe('8px')
    wrapper!.unmount()
    wrapper = undefined
    expect(s.el.style.overflowAnchor).toBe('')
  })

  it('colors: the container colors as roles or CSS colors, also blended by a two-row bar', () => {
    const s = scroller()
    const { bar: el } = bar({ variant: 'medium', scrollBehavior: 'exit-until-collapsed', scrollTarget: s.el, colors: { containerColor: 'surface-container', scrolledContainerColor: '#123456' } })
    expect(el.style.getPropertyValue('--m3-app-bar-container')).toBe('var(--color-surface-container)')
    expect(el.style.getPropertyValue('--m3-app-bar-scrolled-container')).toBe('#123456')
    s.to(24)
    expect(el.style.height).toBe('88px')
  })
})
