import { describe, it, expect, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import MPermissionPrompt from '../components/MPermissionPrompt.vue'

let w: VueWrapper | undefined
afterEach(() => {
  w?.unmount()
  w = undefined
  document.body.innerHTML = ''
})

const buttons = () => [...document.body.querySelectorAll<HTMLButtonElement>('[role=dialog] button')]
const byText = (t: string) => buttons().find((b) => b.textContent?.trim() === t)!

const open = async (props: Record<string, unknown>) => {
  w = mount(MPermissionPrompt, { props: { modelValue: true, title: 'Camera', text: 'To scan codes', icon: 'photo_camera', ...props }, attachTo: document.body })
  await nextTick()
}

describe('MPermissionPrompt', () => {
  it('explains, then closes and emits allow on Continue', async () => {
    await open({})
    expect(document.body.querySelector('[role=dialog]')!.textContent).toContain('To scan codes')
    byText('Continue').click()
    expect(w!.emitted('update:modelValue')![0]).toEqual([false])
    expect(w!.emitted('allow')).toHaveLength(1)
    expect(w!.emitted('dismiss')).toBeUndefined()
  })

  it('Not now and Escape dismiss', async () => {
    await open({})
    byText('Not now').click()
    expect(w!.emitted('dismiss')).toHaveLength(1)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(w!.emitted('dismiss')).toHaveLength(2)
  })

  it('denied: the denied text and Open settings instead of Continue', async () => {
    await open({ denied: true, deniedText: 'Turn it on in settings' })
    expect(document.body.querySelector('[role=dialog]')!.textContent).toContain('Turn it on in settings')
    expect(byText('Continue')).toBeUndefined()
    byText('Open settings').click()
    expect(w!.emitted('settings')).toHaveLength(1)
  })

  it('denied without settings: only Close', async () => {
    await open({ denied: true, settings: false })
    expect(buttons().map((b) => b.textContent?.trim())).toEqual(['Close'])
  })
})
