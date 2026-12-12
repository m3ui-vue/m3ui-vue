import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import MAbsolute from '../components/MAbsolute.vue'
import MFixed from '../components/MFixed.vue'
import MRelative from '../components/MRelative.vue'
import MSticky from '../components/MSticky.vue'
import MBox from '../components/MBox.vue'
import MFlex from '../components/MFlex.vue'
import MStack from '../components/MStack.vue'
import MGrid from '../components/MGrid.vue'
import MCenter from '../components/MCenter.vue'
import MSpacer from '../components/MSpacer.vue'
import MAspectRatio from '../components/MAspectRatio.vue'
import MContainer from '../components/MContainer.vue'
import MResponsive from '../components/MResponsive.vue'
import MTitle from '../components/MTitle.vue'
import MSubtitle from '../components/MSubtitle.vue'
import MSection from '../components/MSection.vue'
import MAppBar from '../components/MAppBar.vue'
import MAppLayout from '../components/MAppLayout.vue'
import MFooter from '../components/MFooter.vue'

const style = (w: { element: Element }) => (w.element as HTMLElement).style

describe('MAbsolute', () => {
  it('defaults to 8px from the top-left corner', () => {
    const s = style(mount(MAbsolute, { slots: { default: 'x' } }))
    expect(s.position).toBe('absolute')
    expect(s.top).toBe('8px')
    expect(s.left).toBe('8px')
    expect(s.right).toBe('')
  })

  it('uses only the edges it is given, numbers as px', () => {
    const s = style(mount(MAbsolute, { props: { right: 4, bottom: '1rem' } }))
    expect(s.right).toBe('4px')
    expect(s.bottom).toBe('1rem')
    expect(s.top).toBe('')
    expect(s.left).toBe('')
  })

  it('places by placement with offsets', () => {
    const s = style(mount(MAbsolute, { props: { placement: 'bottom-right', offset: 12, offsetX: '2rem' } }))
    expect(s.bottom).toBe('12px')
    expect(s.right).toBe('2rem')
    expect(s.top).toBe('')
  })

  it('centers on both axes with a single translate', () => {
    const s = style(mount(MAbsolute, { props: { placement: 'center' } }))
    expect(s.top).toBe('50%')
    expect(s.left).toBe('50%')
    expect(s.transform).toBe('translate(-50%, -50%)')
  })

  it('centers on one axis for top-center and center-left', () => {
    const t = style(mount(MAbsolute, { props: { placement: 'top-center' } }))
    expect(t.transform).toBe('translateX(-50%)')
    expect(t.top).toBe('0px')
    const l = style(mount(MAbsolute, { props: { placement: 'center-left' } }))
    expect(l.transform).toBe('translateY(-50%)')
    expect(l.left).toBe('0px')
  })

  it('inset fills its parent and keeps the z-index', () => {
    const s = style(mount(MAbsolute, { props: { inset: true, zIndex: 3 } }))
    expect(s.inset).toBe('0')
    expect(s.zIndex).toBe('3')
  })
})

describe('MFixed', () => {
  it('is fixed with z-index 50 by default', () => {
    const s = style(mount(MFixed, { props: { bottom: 16, right: 16 } }))
    expect(s.position).toBe('fixed')
    expect(s.zIndex).toBe('50')
    expect(s.bottom).toBe('16px')
    expect(s.right).toBe('16px')
  })

  it('places by placement', () => {
    const s = style(mount(MFixed, { props: { placement: 'top-right', offset: 8 } }))
    expect(s.top).toBe('8px')
    expect(s.right).toBe('8px')
  })

  it('inset covers the viewport', () => {
    const s = style(mount(MFixed, { props: { inset: true } }))
    expect(s.inset).toBe('0')
  })
})

describe('MRelative and MSticky', () => {
  it('MRelative is a relative wrapper around its slot', () => {
    const w = mount(MRelative, { slots: { default: () => h('i', 'child') } })
    expect(w.classes()).toContain('relative')
    expect(w.find('i').text()).toBe('child')
  })

  it('MSticky sticks at top 0, z-index 40 by default', () => {
    const s = style(mount(MSticky))
    expect(s.position).toBe('sticky')
    expect(s.top).toBe('0px')
    expect(s.zIndex).toBe('40')
  })

  it('MSticky takes a top offset as a number or CSS length', () => {
    expect(style(mount(MSticky, { props: { top: 64 } })).top).toBe('64px')
    expect(style(mount(MSticky, { props: { top: '4rem', zIndex: 2 } })).top).toBe('4rem')
  })
})

describe('MBox', () => {
  it('renders a bare div by default', () => {
    const w = mount(MBox, { slots: { default: 'c' } })
    expect(w.element.tagName).toBe('DIV')
    expect(w.element.className).toBe('')
  })

  it('maps surface, padding, rounded, elevation and border to token classes', () => {
    const w = mount(MBox, { props: { surface: 'primary-container', padding: 'md', rounded: 'xl', elevation: 2, border: true } })
    for (const c of ['bg-primary-container', 'text-on-primary-container', 'p-4', 'rounded-xl', 'shadow-elevation-2', 'border', 'border-outline-variant']) {
      expect(w.classes()).toContain(c)
    }
  })

  it('renders as the given tag', () => {
    expect(mount(MBox, { props: { tag: 'section' } }).element.tagName).toBe('SECTION')
  })
})

describe('MFlex', () => {
  it('is a row with stretch alignment by default', () => {
    const w = mount(MFlex)
    expect(w.classes()).toEqual(expect.arrayContaining(['flex', 'flex-row', 'items-stretch', 'justify-start', 'gap-0']))
    expect(w.classes()).not.toContain('flex-wrap')
  })

  it('maps direction, align, justify, gap, wrap and inline', () => {
    const w = mount(MFlex, { props: { direction: 'column-reverse', align: 'baseline', justify: 'between', gap: 'lg', wrap: true, inline: true } })
    expect(w.classes()).toEqual(expect.arrayContaining(['inline-flex', 'flex-col-reverse', 'items-baseline', 'justify-between', 'gap-6', 'flex-wrap']))
    expect(w.classes()).not.toContain('flex')
  })
})

describe('MStack', () => {
  it('is a column with a md gap by default', () => {
    const w = mount(MStack)
    expect(w.classes()).toEqual(expect.arrayContaining(['flex', 'flex-col', 'gap-4']))
  })

  it('puts a separator between children when divider is set, and drops the gap', () => {
    const w = mount(MStack, { props: { divider: true }, slots: { default: () => [h('p', 'a'), h('p', 'b'), h('p', 'c')] } })
    expect(w.findAll('[role="separator"]')).toHaveLength(2)
    expect(w.findAll('p').map((p) => p.text())).toEqual(['a', 'b', 'c'])
    expect(w.classes()).not.toContain('gap-4')
    expect(w.find('[role="separator"]').classes()).toContain('h-px')
  })

  it('divides the rendered children only, past v-if comments and v-for fragments', () => {
    const w = mount({
      components: { MStack },
      data: () => ({ items: ['x', 'y', 'z'] }),
      template: '<MStack divider><p>a</p><p v-if="false">hidden</p><p v-for="i in items" :key="i">{{ i }}</p></MStack>',
    })
    const seq = [...w.element.children].map((el) => (el.getAttribute('role') === 'separator' ? '|' : el.textContent))
    expect(seq).toEqual(['a', '|', 'x', '|', 'y', '|', 'z'])
  })

  it('row dividers are vertical lines', () => {
    const w = mount(MStack, { props: { divider: true, direction: 'row' }, slots: { default: () => [h('p', 'a'), h('p', 'b')] } })
    expect(w.classes()).toContain('flex-row')
    expect(w.find('[role="separator"]').classes()).toContain('w-px')
  })
})

describe('MGrid', () => {
  it('is one column with a md gap by default', () => {
    const w = mount(MGrid)
    expect(w.classes()).toEqual(expect.arrayContaining(['grid', 'grid-cols-1', 'gap-4', 'items-stretch']))
  })

  it('adds responsive column classes only for the breakpoints given', () => {
    const w = mount(MGrid, { props: { cols: 2, md: 3, xl: 12, gap: 'xs', alignItems: 'center' } })
    expect(w.classes()).toEqual(expect.arrayContaining(['grid-cols-2', 'md:grid-cols-3', 'xl:grid-cols-12', 'gap-1', 'items-center']))
    expect(w.classes().some((c) => c.startsWith('sm:') || c.startsWith('lg:'))).toBe(false)
  })
})

describe('MCenter, MSpacer and MAspectRatio', () => {
  it('MCenter centers in both axes, inline on demand', () => {
    expect(mount(MCenter).classes()).toEqual(expect.arrayContaining(['flex', 'items-center', 'justify-center']))
    expect(mount(MCenter, { props: { inline: true } }).classes()).toContain('inline-flex')
  })

  it('MSpacer is a flex-1 filler', () => {
    expect(mount(MSpacer).classes()).toEqual(['flex-1'])
  })

  it('MAspectRatio sets aspect-ratio, 16/9 by default', () => {
    expect(style(mount(MAspectRatio)).aspectRatio.replace(/ /g, '')).toBe('16/9')
    expect(style(mount(MAspectRatio, { props: { ratio: 1.5 } })).aspectRatio).toMatch(/^1\.5/)
  })
})

describe('MContainer', () => {
  it('is a centered, padded lg container by default', () => {
    const w = mount(MContainer)
    expect(w.classes()).toEqual(expect.arrayContaining(['w-full', 'max-w-screen-lg', 'mx-auto', 'px-4']))
  })

  it('fluid drops the max width; centered and padding can be turned off', () => {
    const w = mount(MContainer, { props: { fluid: true, centered: false, padding: false, maxWidth: 'sm' } })
    expect(w.classes()).toContain('max-w-full')
    expect(w.classes()).not.toContain('max-w-screen-sm')
    expect(w.classes()).not.toContain('mx-auto')
    expect(w.classes()).not.toContain('px-4')
  })
})

describe('MResponsive', () => {
  it('show md-up hides below md', () => {
    expect(mount(MResponsive, { props: { show: 'md-up' } }).classes()).toEqual(['hidden', 'md:block'])
  })

  it('hide md-down is the same as show md-up', () => {
    expect(mount(MResponsive, { props: { hide: 'md-down' } }).classes()).toEqual(['hidden', 'md:block'])
  })

  it('without show/hide it adds no class, and renders the given tag', () => {
    const w = mount(MResponsive, { props: { tag: 'span' } })
    expect(w.element.tagName).toBe('SPAN')
    expect(w.classes()).toEqual([])
  })
})

describe('MTitle and MSubtitle', () => {
  it('MTitle maps size to a headline variant in medium weight', () => {
    const w = mount(MTitle, { props: { size: 'small' }, slots: { default: 'Hello' } })
    expect(w.text()).toBe('Hello')
    expect(w.classes()).toContain('text-headline-small')
    expect(w.classes()).toContain('font-medium')
  })

  it('MSubtitle maps size to a body variant in on-surface-variant', () => {
    const w = mount(MSubtitle, { props: { size: 'medium' }, slots: { default: 'Sub' } })
    expect(w.classes()).toContain('text-body-medium')
    expect(w.classes()).toContain('text-on-surface-variant')
  })
})

describe('MSection', () => {
  it('renders a section with its title, subtitle and content', () => {
    const w = mount(MSection, { props: { title: 'Title', subtitle: 'Sub' }, slots: { default: () => h('div', { class: 'body' }, 'Body') } })
    expect(w.element.tagName).toBe('SECTION')
    expect(w.text()).toContain('Title')
    expect(w.text()).toContain('Sub')
    expect(w.find('.body').exists()).toBe(true)
    expect(w.find('.text-title-large').text()).toBe('Title')
  })

  it('applies the gap and title variant', () => {
    const w = mount(MSection, { props: { title: 'T', gap: 'xl', titleVariant: 'headline-small' } })
    expect(w.classes()).toContain('gap-8')
    expect(w.find('.text-headline-small').exists()).toBe(true)
  })

  it('shows the divider only when asked', () => {
    expect(mount(MSection, { props: { title: 'T' } }).find('.h-px').exists()).toBe(false)
    expect(mount(MSection, { props: { title: 'T', divider: true } }).find('.h-px').exists()).toBe(true)
  })

  it('renders no header without title, subtitle or header slots', () => {
    const w = mount(MSection, { slots: { default: 'only body' } })
    expect(w.element.children).toHaveLength(0)
    expect(w.text()).toBe('only body')
  })

  it('renders a subtitle passed only through its slot', () => {
    const w = mount(MSection, { slots: { subtitle: () => h('em', 'Slot sub') } })
    expect(w.find('em').text()).toBe('Slot sub')
  })

  it('renders header actions', () => {
    const w = mount(MSection, { props: { title: 'T' }, slots: { actions: () => h('button', 'Act') } })
    expect(w.find('button').text()).toBe('Act')
  })
})

describe('MAppBar', () => {
  it('lays out leading, content and trailing slots in a 64px row', () => {
    const w = mount(MAppBar, { slots: { leading: () => h('b', 'L'), default: () => 'Title', trailing: () => h('i', 'T') } })
    expect(w.text()).toBe('LTitleT')
    expect(w.find('.h-16').exists()).toBe(true)
    expect(w.classes()).toContain('bg-surface')
  })

  it('maps color, dense, elevated and bordered', () => {
    const w = mount(MAppBar, { props: { color: 'primary', dense: true, elevated: true, bordered: true } })
    expect(w.classes()).toEqual(expect.arrayContaining(['bg-primary', 'text-on-primary', 'shadow-elevation-2', 'border-b']))
    expect(w.find('.h-12').exists()).toBe(true)
  })

  it('skips the leading/trailing boxes when their slots are empty', () => {
    const w = mount(MAppBar, { slots: { default: () => 'Only' } })
    expect(w.findAll('.shrink-0')).toHaveLength(0)
  })
})

describe('MAppLayout', () => {
  it('renders each slot in its landmark', () => {
    const w = mount(MAppLayout, {
      slots: { drawer: () => 'D', header: () => 'H', default: () => 'Main', footer: () => 'F', fab: () => h('button', 'Fab') },
    })
    expect(w.find('aside').text()).toBe('D')
    expect(w.find('header').text()).toBe('H')
    expect(w.find('main').text()).toBe('Main')
    expect(w.find('footer').text()).toBe('F')
    // The FAB sits outside the scrolling main
    expect(w.find('main button').exists()).toBe(false)
    expect(w.find('button').text()).toBe('Fab')
  })

  it('omits empty landmarks and takes a custom height', () => {
    const w = mount(MAppLayout, { props: { height: '100%' }, slots: { default: () => 'Main' } })
    expect(w.find('aside').exists()).toBe(false)
    expect(w.find('header').exists()).toBe(false)
    expect(w.find('footer').exists()).toBe(false)
    expect(style(w).height).toBe('100%')
  })

  it('drawerRight orders the drawer after the main area', () => {
    const w = mount(MAppLayout, { props: { drawerRight: true }, slots: { drawer: () => 'D', default: () => 'M' } })
    expect(w.find('aside').classes()).toContain('order-2')
    expect(w.find('main').element.parentElement!.classList.contains('order-1')).toBe(true)
  })
})

describe('MFooter', () => {
  it('is a footer with only the regions whose slots are used', () => {
    const w = mount(MFooter, { slots: { brand: () => 'Brand', bottom: () => '© 2026' } })
    expect(w.element.tagName).toBe('FOOTER')
    expect(w.element.children).toHaveLength(2)
    expect(w.text()).toContain('Brand')
    expect(w.text()).toContain('© 2026')
  })

  it('maps surface and bordered', () => {
    const w = mount(MFooter, { props: { surface: 'inverse', bordered: true } })
    expect(w.classes()).toEqual(expect.arrayContaining(['bg-inverse-surface', 'text-inverse-on-surface', 'border-t']))
  })
})
