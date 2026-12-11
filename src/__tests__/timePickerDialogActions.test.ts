import { describe, it, expect, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import MTimePickerModal from '../components/MTimePickerModal.vue'

// The dialog's actions row placed as Compose's TimePickerCustomLayout (24dp around, the actions right under the
// content, 24dp under them; landscape 4dp after the content, 8dp under) and VibrantTimePickerCustomLayout (12dp
// around, 12dp between; landscape 24dp after the content)

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

async function open(props: Record<string, unknown>) {
  wrapper = mount(MTimePickerModal, { props: { modelValue: '09:30', show: true, ...props }, attachTo: document.body })
  for (let i = 0; i < 3; i++) await nextTick()
  const actions = document.body.querySelector<HTMLElement>('[data-time-actions]')!
  return { actions, box: actions.parentElement! }
}
const classes = (el: HTMLElement) => el.className.split(/\s+/)

describe('MTimePickerModal actions (TimePickerDialog)', () => {
  it('portrait: 24dp around, the actions right under the content', async () => {
    const { actions, box } = await open({})
    expect(classes(box)).toContain('p-6')
    expect(actions.className).not.toMatch(/\bmt-/)
  })

  it('landscape: 4dp after the content, 8dp under', async () => {
    const { actions, box } = await open({ layout: 'horizontal' })
    expect(classes(box)).toEqual(expect.arrayContaining(['px-6', 'pt-6', 'pb-2']))
    expect(classes(actions)).toContain('mt-1')
  })

  it('vibrant: 12dp around and between', async () => {
    const { actions, box } = await open({ vibrant: true })
    expect(classes(box)).toContain('p-3')
    expect(classes(actions)).toContain('mt-3')
  })

  it('vibrant landscape: 24dp after the content', async () => {
    const { actions } = await open({ vibrant: true, layout: 'horizontal' })
    expect(classes(actions)).toContain('mt-6')
  })
})
