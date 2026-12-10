import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MAppBarRow from '../components/MAppBarRow.vue'
import MAppBarColumn from '../components/MAppBarColumn.vue'

// happy-dom has no layout: every item and the ⋮ button measure 48px, the row whatever `room` says
let room = 1000
const desc = Object.getOwnPropertyDescriptors(HTMLElement.prototype)
function mockLayout() {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return this.classList.contains('m3-app-bar-row-item') ? 48 : 0 } })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.classList.contains('m3-app-bar-row-item') ? 48 : 0 } })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return this.classList.contains('m3-app-bar-row') ? room : 0 } })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.classList.contains('m3-app-bar-row') ? room : 0 } })
}
afterEach(() => {
  for (const k of ['offsetWidth', 'offsetHeight', 'clientWidth', 'clientHeight'] as const) Object.defineProperty(HTMLElement.prototype, k, desc[k]!)
  document.body.innerHTML = ''
})

const items = () => [
  { icon: 'edit', label: 'Edit', onClick: vi.fn() },
  { icon: 'share', label: 'Share' },
  { icon: 'star', label: 'Favorite', checked: false, onCheckedChange: vi.fn() },
  { icon: 'delete', label: 'Delete' },
]
const shown = (w: ReturnType<typeof mount>) => w.findAll('.m3-app-bar-row-item').filter((el) => !el.classes('m3-app-bar-row-hidden'))
const settle = async () => { for (let i = 0; i < 4; i++) await nextTick() }

describe('MAppBarRow', () => {
  it('shows every item and no ⋮ when they fit', async () => {
    mockLayout(); room = 192
    const w = mount(MAppBarRow, { props: { items: items() }, attachTo: document.body })
    await settle()
    expect(shown(w).length).toBe(4)
    expect(w.findAll('[aria-label="More options"]').length).toBe(1)
    expect(w.find('[aria-label="More options"]').element.closest('[inert]')).not.toBeNull()
  })

  it('collapses what doesn\'t fit into the ⋮ menu, by label', async () => {
    mockLayout(); room = 150
    const list = items()
    const w = mount(MAppBarRow, { props: { items: list }, attachTo: document.body })
    await settle()
    // 2 items + ⋮ fit in 150 (48 reserved for ⋮, 2 × 48 = 96 ≤ 102)
    expect(shown(w).length).toBe(3)
    const hidden = w.findAll('.m3-app-bar-row-hidden')
    expect(hidden.length).toBe(2)
    expect(hidden.every((el) => el.attributes('inert') !== undefined)).toBe(true)
    await w.find('[aria-label="More options"]').trigger('click')
    await settle()
    const labels = [...document.body.querySelectorAll('.fixed button')].map((b) => b.textContent?.trim())
    expect(labels.some((t) => t?.includes('Favorite'))).toBe(true)
    expect(labels.some((t) => t?.includes('Delete'))).toBe(true)
    expect(labels.some((t) => t?.includes('Edit'))).toBe(false)
    expect(labels.find((t) => t?.includes('Delete'))).toContain('delete') // its icon
  })

  it('a toggle flipped from the menu calls onCheckedChange and emits toggle', async () => {
    mockLayout(); room = 100
    const list = items()
    const w = mount(MAppBarRow, { props: { items: list }, attachTo: document.body })
    await settle()
    await w.find('[aria-label="More options"]').trigger('click')
    await settle()
    const fav = [...document.body.querySelectorAll<HTMLElement>('.fixed button')].find((b) => b.textContent?.includes('Favorite'))!
    fav.click()
    await settle()
    expect(list[2]!.onCheckedChange).toHaveBeenCalledWith(true)
    expect(w.emitted('toggle')?.[0]?.[1]).toBe(true)
  })

  it('a click in the bar calls onClick and emits click', async () => {
    mockLayout(); room = 1000
    const list = items()
    const w = mount(MAppBarRow, { props: { items: list }, attachTo: document.body })
    await settle()
    await w.find('[aria-label="Edit"]').trigger('click')
    expect(list[0]!.onClick).toHaveBeenCalled()
    expect(w.emitted('click')?.[0]?.[0]).toMatchObject({ label: 'Edit' })
  })

  it('maxItemCount keeps its last place for the ⋮ button', async () => {
    mockLayout(); room = 1000
    const w = mount(MAppBarRow, { props: { items: items(), maxItemCount: 3 }, attachTo: document.body })
    await settle()
    expect(shown(w).length).toBe(3) // 2 items + ⋮
  })

  it("with maxItemCount it asks only for the room it can use (not the hidden items'), leaving the rest to the title", async () => {
    mockLayout(); room = 1000
    const w = mount(MAppBarRow, { props: { items: items(), maxItemCount: 3 }, attachTo: document.body })
    await settle()
    // 2 items + ⋮ at 48px each
    expect((w.element as HTMLElement).style.width).toBe('144px')
    await w.setProps({ maxItemCount: Infinity })
    await settle()
    expect((w.element as HTMLElement).style.width).toBe('192px')
  })

  it('draws custom items through its slots', async () => {
    mockLayout(); room = 1000
    const w = mount(MAppBarRow, {
      props: { items: [{ label: 'Avatar', custom: true }] },
      slots: { item: ({ item }: any) => h('span', { class: 'custom' }, item.label) },
      attachTo: document.body,
    })
    await settle()
    expect(w.find('.custom').text()).toBe('Avatar')
  })

  it('MAppBarColumn stacks them and fits the height', async () => {
    mockLayout(); room = 150
    const w = mount(MAppBarColumn, { props: { items: items() }, attachTo: document.body })
    await settle()
    expect(w.find('.m3-app-bar-row--vertical').exists()).toBe(true)
    expect(shown(w).length).toBe(3)
    expect(w.find('[aria-label="More options"] .material-symbols-outlined, [aria-label="More options"]').html()).toContain('more_horiz')
  })
})
