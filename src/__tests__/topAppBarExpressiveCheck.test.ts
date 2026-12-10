import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MTopAppBar from '../components/MTopAppBar.vue'

// Checked against androidx AppBar.kt: TopAppBarMeasurePolicy (title inset and centering, baseline-based title bottom
// padding), TwoRowsTopAppBar (color follows the collapse), settleAppBar (exit-until-collapsed snaps too, only after
// the fling, never under a finger)
let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function bar(props: Record<string, unknown>, slots: Record<string, string> = {}) {
  wrapper?.unmount()
  wrapper = mount(MTopAppBar, { props: { title: 'Inbox', ...props }, slots, attachTo: document.body })
  return wrapper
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

describe('MTopAppBar vs AppBar.kt', () => {
  it('insets the title like TopAppBarLayout: 4dp padding after the 48dp navigation target, no extra gap', () => {
    const w = bar({ navigationIcon: 'menu' })
    const row = w.find('header > div')
    expect(row.classes()).not.toContain('gap-1')
    const title = w.find('h1').element.parentElement!
    expect(title.classList).toContain('px-1')
    expect(title.classList).not.toContain('px-4')
  })

  it('centers a centered title on the whole bar, not between the navigation icon and the actions', () => {
    const w = bar({ variant: 'center', navigationIcon: 'menu' }, { actions: '<button>a</button><button>b</button>' })
    const row = w.find('header > div')
    expect(row.classes()).toEqual(expect.arrayContaining(['grid', 'grid-cols-[1fr_auto_1fr]']))
    expect(w.find('h1').element.parentElement!.classList).toContain('col-start-2')
    expect(w.find('header > div > div:last-child').classes()).toContain('col-start-3')
    // A start-aligned small bar keeps the flex row
    const s = bar({ navigationIcon: 'menu' })
    expect(s.find('header > div').classes()).toContain('flex')
  })

  it('titleAlignment center also centers a small bar (TopAppBar titleHorizontalAlignment)', () => {
    const w = bar({ titleAlignment: 'center' })
    expect(w.find('header > div').classes()).toContain('grid')
    expect(w.find('h1').element.parentElement!.classList).toContain('text-center')
  })

  it.each([
    [{ variant: 'medium' }, '48px', '16px'],
    [{ variant: 'large' }, '88px', '20px'],
    [{ variant: 'medium', flexible: true }, '48px', '16px'],
    [{ variant: 'medium', flexible: true, subtitle: 'Work' }, '72px', '19px'],
    [{ variant: 'large', flexible: true }, '56px', '18px'],
    [{ variant: 'large', flexible: true, subtitle: 'Work' }, '88px', '21px'],
  ])('measures the %o title bottom padding from the baseline, in a block as tall as the expanded row', (props, block, gap) => {
    const w = bar(props)
    const spacer = w.find('[data-title-gap]').element as HTMLElement
    expect(spacer.style.height).toBe(gap)
    expect((spacer.parentElement as HTMLElement).style.height).toBe(block)
    expect(w.find('.items-end').classes()).not.toContain('pb-6')
  })

  it("doesn't put a CSS color transition on a two-row bar, whose color follows the collapse frame by frame", () => {
    expect(bar({ variant: 'large' }).find('header').classes().join(' ')).not.toContain('transition')
    expect(bar({}).find('header').classes()).toContain('transition-[background-color,box-shadow]')
  })

  it('exit-until-collapsed: a bar left half-way snaps, scrolling the content to where the bar ends', () => {
    vi.useFakeTimers()
    const s = scroller()
    const w = bar({ variant: 'medium', scrollBehavior: 'exit-until-collapsed', scrollTarget: s.el })
    const header = w.find('header').element as HTMLElement
    // 30 of the 48px collapsed: past half, it collapses
    s.to(30)
    expect(header.style.height).toBe('82px')
    vi.advanceTimersByTime(1500)
    expect(s.el.scrollTop).toBe(48)
    expect(header.style.height).toBe('64px')
    // 10px from the top: it opens again, the content back at its start
    s.to(10)
    vi.advanceTimersByTime(1500)
    expect(s.el.scrollTop).toBe(0)
    expect(header.style.height).toBe('')
  })

  it("enter-always: doesn't settle under a finger holding still, only once it lifts", () => {
    vi.useFakeTimers()
    const s = scroller()
    const w = bar({ scrollBehavior: 'enter-always', scrollTarget: s.el })
    const header = w.find('header').element as HTMLElement
    s.el.dispatchEvent(new Event('touchstart'))
    s.to(20)
    expect(header.style.height).toBe('44px')
    vi.advanceTimersByTime(1500)
    expect(header.style.height).toBe('44px')
    s.el.dispatchEvent(new Event('touchend'))
    vi.advanceTimersByTime(1500)
    // Less than half hidden: back fully open
    expect(header.style.height).toBe('')
  })
})
