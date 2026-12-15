import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, withDirectives } from 'vue'
import MPortal from '../components/_MPortal.vue'
import { vTooltip } from '../directives/vTooltip'
import { overlayRoot } from '../composables/_overlayRoot'

function enterFullscreen(el: Element | null) {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => el })
  document.dispatchEvent(new Event('fullscreenchange'))
}
afterEach(() => {
  enterFullscreen(null)
  document.body.innerHTML = ''
})

describe('overlays in fullscreen', () => {
  it('portals go into the element in fullscreen (the only thing drawn), and back to <body> after', async () => {
    const stage = document.createElement('div')
    document.body.appendChild(stage)
    const w = mount(defineComponent({ render: () => h(MPortal, null, () => h('p', { class: 'pop' }, 'Menu')) }), { attachTo: document.body })
    await nextTick()
    expect(document.querySelector('.pop')!.parentElement).toBe(document.body)
    enterFullscreen(stage)
    await nextTick()
    expect(stage.querySelector('.pop')).not.toBeNull()
    enterFullscreen(null)
    await nextTick()
    expect(document.querySelector('.pop')!.parentElement).toBe(document.body)
    w.unmount()
  })

  it("a fullscreen element that can't hold children (a video) leaves them on <body>; v-tooltip follows the same rule", () => {
    const video = document.createElement('video')
    enterFullscreen(video)
    expect(overlayRoot()).toBe(document.body)
    const stage = document.createElement('section')
    document.body.appendChild(stage)
    enterFullscreen(stage)
    const w = mount(defineComponent({ setup: () => () => withDirectives(h('button', 'Save'), [[vTooltip, { text: 'Save changes', delay: 0 }]]) }), { attachTo: stage })
    w.element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', bubbles: true }))
    return new Promise<void>((r) => setTimeout(() => {
      expect(stage.querySelector('[role="tooltip"]')).not.toBeNull()
      w.unmount()
      r()
    }, 10))
  })
})
