import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import MDialog from '../components/MDialog.vue'

describe('MDialog', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('renders nothing when closed', () => {
    mount(MDialog, {
      props: { modelValue: false },
      attachTo: document.body,
    })
    expect(document.body.querySelector('.fixed')).toBeNull()
  })

  it('renders content when open', () => {
    mount(MDialog, {
      props: { modelValue: true, title: 'Test Dialog' },
      slots: { default: 'Dialog body' },
      attachTo: document.body,
    })
    expect(document.body.textContent).toContain('Test Dialog')
    expect(document.body.textContent).toContain('Dialog body')
  })

  it('emits update:modelValue false when close button clicked', async () => {
    const wrapper = mount(MDialog, {
      props: { modelValue: true, title: 'Test' },
      attachTo: document.body,
    })
    const closeBtn = wrapper.findComponent({ name: 'MIconButton' })
    await closeBtn.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([false])
  })

  it('hides close button when persistent', () => {
    const wrapper = mount(MDialog, {
      props: { modelValue: true, persistent: true, title: 'Test' },
      attachTo: document.body,
    })
    const iconBtn = wrapper.findComponent({ name: 'MIconButton' })
    expect(iconBtn.exists()).toBe(false)
  })

  it('renders actions slot', () => {
    mount(MDialog, {
      props: { modelValue: true, title: 'Test' },
      slots: {
        default: 'Body',
        actions: '<button>OK</button>',
      },
      attachTo: document.body,
    })
    expect(document.body.textContent).toContain('OK')
  })

  it.each([
    ['a Tailwind class', 'max-w-sm', 'max-w-sm', ''],
    ['a length', '420px', '', '420px'],
    ['a CSS function', 'min(90vw, 40rem)', '', 'min(90vw, 40rem)'],
  ])('maxWidth accepts %s', (_name, maxWidth, cls, style) => {
    mount(MDialog, { props: { modelValue: true, maxWidth }, attachTo: document.body })
    const box = document.body.querySelector('.dialog-box') as HTMLElement
    if (cls) expect(box.classList.contains(cls)).toBe(true)
    expect(box.style.maxWidth).toBe(style)
  })

  it('maxHeight accepts a CSS value alongside a class maxWidth', () => {
    mount(MDialog, { props: { modelValue: true, maxWidth: 'max-w-md', maxHeight: '600px' }, attachTo: document.body })
    const box = document.body.querySelector('.dialog-box') as HTMLElement
    expect(box.classList.contains('max-w-md')).toBe(true)
    expect(box.style.maxHeight).toBe('600px')
  })

  it('bare: the content fills the box, with no title row, close button or padding', () => {
    mount(MDialog, {
      props: { modelValue: true, bare: true, title: 'Select date' },
      slots: { default: '<div class="mine">Picker</div>' },
      attachTo: document.body,
    })
    const box = document.body.querySelector('.dialog-box') as HTMLElement
    expect(box.querySelector('.mine')).not.toBeNull()
    expect(box.querySelector('h2')).toBeNull()
    expect(box.querySelector('button')).toBeNull()
    // The title still names it
    expect(box.getAttribute('role')).toBe('dialog')
    expect(box.getAttribute('aria-modal')).toBe('true')
    expect(box.getAttribute('aria-label')).toBe('Select date')
  })

  it('is labelled by its title', () => {
    mount(MDialog, { props: { modelValue: true, title: 'Delete file?' }, attachTo: document.body })
    const box = document.body.querySelector('.dialog-box') as HTMLElement
    const id = box.getAttribute('aria-labelledby')!
    expect(document.getElementById(id)?.textContent).toContain('Delete file?')
  })

  it('a dialog mounted open closes on Escape', async () => {
    const w = mount(MDialog, { props: { modelValue: true }, attachTo: document.body })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(w.emitted('update:modelValue')?.[0]).toEqual([false])
    w.unmount()
  })

  it('bare with fullscreen: the content fills the screen and draws its own top bar', () => {
    const w = mount(MDialog, {
      props: { modelValue: true, bare: true, fullscreen: true, title: 'Edit event' },
      slots: { default: '<header class="mine">My bar</header>' },
      attachTo: document.body,
    })
    const screen = document.body.querySelector('.dialog-fs') as HTMLElement
    expect(screen.querySelector('.mine')).not.toBeNull()
    expect(screen.querySelector('h2')).toBeNull()
    expect(screen.querySelector('button')).toBeNull()
    expect(screen.getAttribute('aria-label')).toBe('Edit event')
    w.unmount()
  })

  it('puts the consumer\'s classes on its surface, over the default background', () => {
    const w = mount(MDialog, {
      props: { modelValue: true, title: 'T', fullscreen: true },
      attrs: { class: 'bg-tertiary-container' },
      attachTo: document.body,
    })
    const screen = document.body.querySelector('.dialog-fs') as HTMLElement
    expect(screen.classList.contains('bg-tertiary-container')).toBe(true)
    // The default is a base-layer class, not a competing bg-* utility
    expect([...screen.classList].filter((c) => c.startsWith('bg-'))).toEqual(['bg-tertiary-container'])
    w.unmount()
  })

  // happy-dom has no layout: give the scroll area a size and scroll it by hand
  function fakeScroll(el: HTMLElement, scrollHeight: number, clientHeight: number) {
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scrollHeight })
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => clientHeight })
    return async (top: number) => {
      el.scrollTop = top
      el.dispatchEvent(new Event('scroll'))
      await nextTick()
    }
  }
  const shown = (el: Element | null) => !!el && (el as HTMLElement).style.display !== 'none'

  it('dividers auto: top one once scrolled off the top, bottom one while more remains', async () => {
    const w = mount(MDialog, {
      props: { modelValue: true, title: 'Terms' },
      slots: { default: '<p>Long</p>', actions: '<button>OK</button>' },
      attachTo: document.body,
    })
    const content = document.body.querySelector('[data-dialog-content]') as HTMLElement
    const top = () => document.body.querySelector('[data-dialog-divider="top"]')
    const bottom = () => document.body.querySelector('[data-dialog-divider="bottom"]')
    const scrollTo = fakeScroll(content, 1000, 300)
    await scrollTo(0)
    expect(shown(top())).toBe(false)
    expect(shown(bottom())).toBe(true)
    await scrollTo(200)
    expect(shown(top())).toBe(true)
    expect(shown(bottom())).toBe(true)
    await scrollTo(700)
    expect(shown(top())).toBe(true)
    expect(shown(bottom())).toBe(false)
    w.unmount()
  })

  it('dividers="always" shows both, "never" none', async () => {
    const w = mount(MDialog, {
      props: { modelValue: true, title: 'T', dividers: 'always' },
      slots: { default: 'Short', actions: '<button>OK</button>' },
      attachTo: document.body,
    })
    const top = () => document.body.querySelector('[data-dialog-divider="top"]')
    const bottom = () => document.body.querySelector('[data-dialog-divider="bottom"]')
    expect(shown(top())).toBe(true)
    expect(shown(bottom())).toBe(true)
    await w.setProps({ dividers: 'never' })
    const scrollTo = fakeScroll(document.body.querySelector('[data-dialog-content]') as HTMLElement, 1000, 300)
    await scrollTo(200)
    expect(shown(top())).toBe(false)
    expect(shown(bottom())).toBe(false)
    w.unmount()
  })

  it('full screen: the header takes surface-container once the content scrolls under it', async () => {
    const w = mount(MDialog, {
      props: { modelValue: true, title: 'Event', fullscreen: true },
      slots: { default: '<p>Long</p>' },
      attachTo: document.body,
    })
    const header = document.body.querySelector('[data-dialog-header]') as HTMLElement
    const scrollTo = fakeScroll(document.body.querySelector('[data-dialog-content]') as HTMLElement, 1000, 300)
    await scrollTo(0)
    expect(header.classList.contains('bg-surface-container')).toBe(false)
    await scrollTo(50)
    expect(header.classList.contains('bg-surface-container')).toBe(true)
    // FullScreenDialog: title-large headline at its regular weight
    expect(header.querySelector('h2')!.classList.contains('font-medium')).toBe(false)
    w.unmount()
  })

  it('takes AlertDialog\'s colors as roles or CSS colors', () => {
    const w = mount(MDialog, {
      props: {
        modelValue: true,
        title: 'T',
        containerColor: 'surface-container-highest',
        iconContentColor: 'tertiary',
        titleContentColor: '#123456',
        textContentColor: 'on-surface',
      },
      slots: { default: 'Body', icon: '<i>i</i>' },
      attachTo: document.body,
    })
    const surface = document.body.querySelector('.m3-dialog-surface') as HTMLElement
    expect(surface.style.backgroundColor).toBe('var(--color-surface-container-highest)')
    expect((surface.querySelector('i')!.parentElement as HTMLElement).style.color).toBe('var(--color-tertiary)')
    expect((surface.querySelector('h2') as HTMLElement).style.color).toBe('#123456')
    expect((surface.querySelector('[data-dialog-content]') as HTMLElement).style.color).toBe('var(--color-on-surface)')
    w.unmount()
  })

  it('with no icon, title or close button the content starts at the 24dp padding', () => {
    const w = mount(MDialog, {
      props: { modelValue: true, closable: false },
      slots: { default: 'Body' },
      attachTo: document.body,
    })
    const surface = document.body.querySelector('.m3-dialog-surface') as HTMLElement
    expect(surface.querySelector('h2')).toBeNull()
    expect((surface.querySelector('[data-dialog-content]') as HTMLElement).classList.contains('pt-6')).toBe(true)
    w.unmount()
  })
})
