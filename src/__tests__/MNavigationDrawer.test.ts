import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MNavigationDrawer from '../components/MNavigationDrawer.vue'

const sections = [{ items: [{ value: 'inbox', label: 'Inbox', icon: 'inbox' }, { value: 'sent', label: 'Sent', icon: 'send' }] }]

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

function open(props: Record<string, unknown> = {}) {
  wrapper = mount(MNavigationDrawer, {
    props: { modelValue: true, sections, ...props },
    attachTo: document.body,
    global: { stubs: { transition: false } },
  })
  const panel = document.body.querySelector<HTMLElement>('.nd-panel')!
  // The open is a Web Animation, and happy-dom's timeline doesn't advance on its own
  panel.getAnimations().forEach((a) => a.finish())
  // happy-dom has no layout
  Object.defineProperty(panel, 'offsetWidth', { value: 300 })
  Object.defineProperty(panel, 'offsetHeight', { value: 300 })
  return panel
}

// Moves 25px per step toward `to`, `msPerStep` apart (the events' timeStamp is what the fling velocity is measured
// from), along x, or along y with `vertical`, starting on `target` (the panel by default)
function swipe(panel: HTMLElement, from: number, to: number, msPerStep = 100, vertical = false, target: HTMLElement = panel) {
  let t = 1000
  const send = (type: string, p: number) => {
    const e = new PointerEvent(type, { pointerId: 1, button: 0, bubbles: true, clientX: vertical ? 150 : p, clientY: vertical ? p : 300 })
    Object.defineProperty(e, 'timeStamp', { value: t })
    ;(type === 'pointerdown' ? target : panel).dispatchEvent(e)
  }
  const dir = Math.sign(to - from)
  send('pointerdown', from)
  for (let x = from; dir * (to - x) >= 0; x += dir * 25) {
    t += msPerStep
    send('pointermove', x)
  }
  send('pointerup', to)
}

describe('MNavigationDrawer swipe to close', () => {
  it('opens as a Web Animation (compositor-run), with the open state inline underneath', () => {
    wrapper = mount(MNavigationDrawer, {
      props: { modelValue: true, sections },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    const panel = document.body.querySelector<HTMLElement>('.nd-panel')!
    expect(panel.getAnimations()).toHaveLength(1)
    expect(panel.style.transform).toBe('translateX(0%)')
    expect(document.body.querySelector<HTMLElement>('.nd-scrim')!.getAnimations()).toHaveLength(1)
  })

  it('closes when slowly swiped past half its width, and springs back from a short swipe', () => {
    const panel = open()
    swipe(panel, 250, 175, 400)
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
    swipe(panel, 250, 50, 400)
    expect(wrapper!.emitted('update:modelValue')).toEqual([[false]])
  })

  it('closes on a quick flick even when it moved less than half', () => {
    const panel = open()
    swipe(panel, 250, 175, 16)
    expect(wrapper!.emitted('update:modelValue')).toEqual([[false]])
  })

  it('swipes toward its own side when it opens from the right', () => {
    const panel = open({ side: 'right' })
    swipe(panel, 100, 25, 16)
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
    swipe(panel, 100, 300, 400)
    expect(wrapper!.emitted('update:modelValue')).toEqual([[false]])
  })

  it('ignores a vertical drag (the items scroll)', () => {
    const panel = open()
    const opts = { pointerId: 1, button: 0, bubbles: true, clientX: 250 }
    panel.dispatchEvent(new PointerEvent('pointerdown', { ...opts, clientY: 300 }))
    panel.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: 240, clientY: 200 }))
    panel.dispatchEvent(new PointerEvent('pointermove', { ...opts, clientX: 40, clientY: 200 }))
    panel.dispatchEvent(new PointerEvent('pointerup', { ...opts, clientX: 40, clientY: 200 }))
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
  })

  it('does not swipe with swipeEnabled false', () => {
    swipe(open({ swipeEnabled: false }), 250, 0, 16)
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
  })

  it('closes a bottom drawer swiped down and a top drawer swiped up', () => {
    let panel = open({ side: 'bottom' })
    swipe(panel, 100, 175, 400, true)
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
    swipe(panel, 100, 300, 400, true)
    expect(wrapper!.emitted('update:modelValue')).toEqual([[false]])
    wrapper!.unmount()
    panel = open({ side: 'top' })
    swipe(panel, 250, 175, 16, true)
    expect(wrapper!.emitted('update:modelValue')).toEqual([[false]])
  })

  it('lets a vertical drawer\'s list scroll first: the drawer follows only once the list is at its edge', () => {
    const panel = open({ side: 'bottom' })
    const list = panel.querySelector<HTMLElement>('[data-nd-list]')!
    Object.defineProperty(list, 'scrollHeight', { value: 600 })
    Object.defineProperty(list, 'clientHeight', { value: 200 })
    list.scrollTop = 50
    swipe(panel, 100, 300, 16, true, list)
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
    // Swiping up never moves it: there's nothing further to open
    list.scrollTop = 0
    swipe(panel, 300, 100, 16, true, list)
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
    swipe(panel, 100, 300, 16, true, list)
    expect(wrapper!.emitted('update:modelValue')).toEqual([[false]])
  })

  it('claims a top/bottom touch swipe on its first move, so the browser never starts its own pan', () => {
    const panel = open({ side: 'bottom' })
    const list = panel.querySelector<HTMLElement>('[data-nd-list]')!
    let ts = 1000
    const touch = (type: string, y: number) => {
      const t = { identifier: 1, clientX: 150, clientY: y, target: list }
      const ev = new Event(type, { bubbles: true, cancelable: true }) as Event & Record<string, unknown>
      Object.assign(ev, { touches: type === 'touchend' ? [] : [t], changedTouches: [t] })
      Object.defineProperty(ev, 'timeStamp', { value: (ts += 400) })
      list.dispatchEvent(ev)
      return ev
    }
    touch('touchstart', 100)
    expect(touch('touchmove', 103).defaultPrevented).toBe(true)
    touch('touchmove', 300)
    touch('touchend', 300)
    expect(wrapper!.emitted('update:modelValue')).toEqual([[false]])
  })

  it('leaves a top/bottom touch swipe toward the open side to the list', () => {
    const panel = open({ side: 'bottom' })
    const list = panel.querySelector<HTMLElement>('[data-nd-list]')!
    const touch = (type: string, y: number) => {
      const t = { identifier: 1, clientX: 150, clientY: y, target: list }
      const ev = new Event(type, { bubbles: true, cancelable: true }) as Event & Record<string, unknown>
      Object.assign(ev, { touches: type === 'touchend' ? [] : [t], changedTouches: [t] })
      list.dispatchEvent(ev)
      return ev
    }
    touch('touchstart', 300)
    expect(touch('touchmove', 297).defaultPrevented).toBe(false)
    expect(touch('touchmove', 100).defaultPrevented).toBe(false)
    touch('touchend', 100)
    expect(wrapper!.emitted('update:modelValue')).toBeUndefined()
  })

  it('keeps a top/bottom swipe out of the list\'s touch-action while the list is at that edge', async () => {
    vi.stubGlobal('CSS', { supports: (p: string, v: string) => p === 'touch-action' && v === 'pan-down' })
    const nextFrame = () => new Promise((r) => requestAnimationFrame(r))
    let panel = open({ side: 'bottom' })
    let list = panel.querySelector<HTMLElement>('[data-nd-list]')!
    Object.defineProperty(list, 'scrollHeight', { value: 600 })
    Object.defineProperty(list, 'clientHeight', { value: 200 })
    await nextFrame()
    // At the top only the finger moving up scrolls natively; down is the drawer's
    expect(list.style.touchAction).toBe('pan-down')
    expect(panel.classList.contains('touch-none')).toBe(true)
    list.scrollTop = 50
    list.dispatchEvent(new Event('scroll'))
    expect(list.style.touchAction).toBe('pan-y')
    wrapper!.unmount()

    panel = open({ side: 'top' })
    list = panel.querySelector<HTMLElement>('[data-nd-list]')!
    Object.defineProperty(list, 'scrollHeight', { value: 200 })
    Object.defineProperty(list, 'clientHeight', { value: 200 })
    await nextFrame()
    expect(list.style.touchAction).toBe('pan-up')
    vi.unstubAllGlobals()
  })
})

describe('MNavigationDrawer open groups', () => {
  const groups = [{
    items: [
      { value: 'mail', label: 'Mail', children: [{ value: 'inbox', label: 'Inbox' }, { value: 'sent', label: 'Sent' }] },
      { value: 'files', label: 'Files', children: [
        { value: 'docs', label: 'Docs', children: [{ value: 'report', label: 'Report' }] },
      ] },
    ],
  }]
  const openItems = () => (wrapper!.vm as unknown as { openItems: Record<string, boolean> }).openItems

  function inline(props: Record<string, unknown> = {}) {
    wrapper = mount(MNavigationDrawer, { props: { modelValue: true, modal: false, sections: groups, ...props } })
  }

  it('opens every group that holds the selected item', () => {
    inline({ selected: 'report' })
    expect(openItems()).toMatchObject({ files: true, docs: true })
    expect(openItems().mail).toBeFalsy()
  })

  it('follows selected, leaving other groups open unless accordion', async () => {
    inline({ selected: 'inbox' })
    await wrapper!.setProps({ selected: 'report' })
    expect(openItems()).toMatchObject({ mail: true, files: true, docs: true })

    wrapper!.unmount()
    inline({ selected: 'inbox', accordion: true })
    await wrapper!.setProps({ selected: 'report' })
    expect(openItems()).toMatchObject({ mail: false, files: true, docs: true })
  })

  it('accordion closes the siblings of a group opened by hand', async () => {
    inline({ accordion: true, selected: 'inbox' })
    const files = wrapper!.findAll('button').find((b) => b.text().includes('Files'))!
    await files.trigger('click')
    expect(openItems()).toMatchObject({ mail: false, files: true })
  })

  it('leaves groups alone with expandSelected false', () => {
    inline({ selected: 'report', expandSelected: false })
    expect(openItems().files).toBeFalsy()
  })
})

describe('MNavigationDrawer collapsedLabels', () => {
  const tree = [{
    items: [
      { value: 'inbox', label: 'Inbox', icon: 'inbox', badge: 4 },
      { value: 'labels', label: 'Labels', icon: 'label', badge: 'New', children: [{ value: 'work', label: 'Work', icon: 'work' }] },
    ],
  }]
  const mountInline = (props: Record<string, unknown> = {}) =>
    (wrapper = mount(MNavigationDrawer, { props: { modelValue: true, modal: false, sections: tree, selected: 'work', ...props } }))

  it('shows each label under its icon, nested items included, with the selection on the pill', () => {
    const w = mountInline({ collapsed: true, collapsedLabels: true })
    expect(w.find('nav').classes()).toContain('nd-rail')
    expect(w.findAll('.nd-rail-label').map((l) => l.text())).toEqual(['Inbox', 'Labels', 'Work'])
    const work = w.findAll('button').find((b) => b.text().includes('Work'))!
    expect(work.classes()).not.toContain('bg-secondary-container')
    expect(work.find('span[aria-hidden="true"]').classes()).toContain('bg-secondary-container')
  })

  it('puts badges on the icon when collapsed: a number as a count, text as a dot', () => {
    const w = mountInline({ collapsed: true })
    const badges = w.findAll('.bg-error')
    expect(badges.map((b) => b.text())).toEqual(['4', ''])
  })

  it('keeps the row look when expanded or without the prop', () => {
    const expanded = mountInline({ collapsed: false, collapsedLabels: true })
    expect(expanded.find('nav').classes()).not.toContain('nd-rail')
    expect(expanded.findAll('button').find((b) => b.text().includes('Work'))!.classes()).toContain('bg-secondary-container')
    expanded.unmount()
    const plain = mountInline({ collapsed: true })
    expect(plain.findAll('.nd-rail-label')).toHaveLength(0)
  })
})

describe('MNavigationDrawer items (NavigationDrawerItem)', () => {
  const tree = [{
    items: [
      { value: 'inbox', label: 'Inbox', icon: 'inbox', selectedIcon: 'inbox_filled', badge: 4 },
      { value: 'web', label: 'Web', icon: 'public', to: '/web' },
      { value: 'labels', label: 'Labels', icon: 'label', children: [{ value: 'work', label: 'Work', icon: 'work', selectedIcon: 'work_filled' }] },
    ],
  }]
  const mountInline = (props: Record<string, unknown> = {}) =>
    (wrapper = mount(MNavigationDrawer, { props: { modelValue: true, modal: false, sections: tree, ...props } }))
  const row = (label: string) => wrapper!.findAll('button, a').find((b) => b.text().includes(label))!
  const modalRow = (label: string) =>
    Array.from(document.body.querySelectorAll<HTMLElement>('.nd-panel button, .nd-panel a')).find((b) => b.textContent!.includes(label))!

  it('swaps to selectedIcon while selected, nested items included', async () => {
    mountInline({ selected: 'inbox' })
    expect(row('Inbox').find('.material-symbols-outlined').text()).toBe('inbox_filled')
    await wrapper!.setProps({ selected: 'work' })
    expect(row('Inbox').find('.material-symbols-outlined').text()).toBe('inbox')
    expect(row('Work').find('.material-symbols-outlined').text()).toBe('work_filled')
  })

  it('swaps the icon in the modal drawer too', () => {
    open({ sections: tree, selected: 'inbox' })
    expect(modalRow('Inbox').querySelector('.material-symbols-outlined')!.textContent).toBe('inbox_filled')
  })

  it('renders a string `to` as a plain link without vue-router, not an unresolved RouterLink tag', () => {
    mountInline()
    const web = row('Web')
    expect(web.element.tagName).toBe('A')
    expect(web.attributes('href')).toBe('/web')
    expect(wrapper!.html()).not.toMatch(/routerlink/i)
  })

  it('marks the selected item with aria-current and emits update:selected', async () => {
    mountInline({ selected: 'inbox' })
    expect(row('Inbox').attributes('aria-current')).toBe('page')
    expect(row('Web').attributes('aria-current')).toBeUndefined()
    await row('Web').trigger('click')
    expect(wrapper!.emitted('update:selected')).toEqual([['web']])
  })

  it('names the drawer "Navigation menu" (Compose paneTitle), modal and inline', () => {
    open({ sections: tree })
    expect(document.body.querySelector('[role="dialog"]')!.getAttribute('aria-label')).toBe('Navigation menu')
    wrapper!.unmount()
    mountInline()
    expect(wrapper!.find('nav').attributes('aria-label')).toBe('Navigation menu')
  })

  it('makes a closed inline drawer inert so its items leave the Tab order', async () => {
    mountInline()
    expect(wrapper!.find('nav').attributes('inert')).toBeUndefined()
    await wrapper!.setProps({ modelValue: false })
    expect(wrapper!.find('nav').attributes('inert')).toBeDefined()
  })

  it('gives each row a state layer (hover, focus, press), but not the rail look, which has its pill', () => {
    mountInline({ selected: 'inbox' })
    expect(row('Inbox').attributes('data-m3-state-layer')).toBe('')
    expect(row('Web').attributes('data-m3-state-layer')).toBe('')
    expect(row('Web').classes().some((c) => c.startsWith('hover:bg-'))).toBe(false)
    wrapper!.unmount()
    mountInline({ collapsed: true, collapsedLabels: true })
    expect(row('Inbox').attributes('data-m3-state-layer')).toBe('off')
  })

  it('pads rows 24dp at the end and colors the badge like the label (LabelLarge)', () => {
    mountInline({ selected: 'inbox' })
    // 24dp end through the drawer's --nd-open (one transition for every row: .nd-pad = 12 + 12 × open)
    expect(row('Inbox').classes()).toContain('nd-pad')
    const badge = row('Inbox').findAll('span').find((s) => s.text() === '4')!
    expect(badge.classes()).toContain('text-label-large')
    expect(badge.classes()).not.toContain('text-on-surface-variant')
    wrapper!.unmount()
    open({ sections: tree, selected: 'web' })
    const inbox = modalRow('Inbox')
    expect(inbox.classList).toContain('pe-6')
    const modalBadge = Array.from(inbox.querySelectorAll('span')).find((s) => s.textContent!.trim() === '4')!
    expect(modalBadge.classList).toContain('text-on-surface-variant')
  })

  it('pins the #footer slot under the scrolling list', () => {
    wrapper = mount(MNavigationDrawer, {
      props: { modelValue: true, sections: tree },
      slots: { footer: '<button class="logout">Sign out</button>' },
      attachTo: document.body,
      global: { stubs: { transition: false } },
    })
    const footer = document.body.querySelector('.logout')!
    expect(footer).not.toBeNull()
    expect(footer.closest('[data-nd-list]')).toBeNull()
    expect(footer.closest('.nd-panel')).not.toBeNull()
  })
})

// NavigationDrawer.kt: DismissibleDrawerSheet/PermanentDrawerSheet use drawerShape = RectangleShape and no border
describe('MNavigationDrawer inline sheet', () => {
  it('draws a rectangle with no border, on either side', async () => {
    wrapper = mount(MNavigationDrawer, { props: { modelValue: true, modal: false, sections } })
    for (const side of ['start', 'end'] as const) {
      await wrapper.setProps({ side })
      const cls = [...wrapper.find('nav.nd-inline').classes()]
      expect(cls.filter((c) => /^(border|rounded)/.test(c))).toEqual([])
    }
  })

  it('still takes a border or corners passed as classes', () => {
    wrapper = mount(MNavigationDrawer, { props: { modelValue: true, modal: false, sections }, attrs: { class: 'border-e border-outline-variant' } })
    expect(wrapper.find('nav.nd-inline').classes()).toContain('border-e')
  })
})
