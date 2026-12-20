import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import MRouteTransition from '../components/MRouteTransition.vue'
import {
  __resetRouteTransition, builtInTransitionPresets, defineTransitionPreset, useRouteTransition,
  type PageTransitionContext,
} from '../composables/useRouteTransition'

const finishAll = () => document.querySelectorAll('.m3-route-transition, .m3-route-transition *').forEach((el) => el.getAnimations?.().forEach((a) => a.finish()))
const settle = async () => {
  for (let i = 0; i < 4; i++) {
    finishAll()
    await new Promise((r) => setTimeout(r, 0))
    await nextTick()
  }
}

afterEach(() => {
  __resetRouteTransition()
  delete document.documentElement.dataset.m3Motion
  document.body.innerHTML = ''
})

/** A transition over a keyed view; `page.value = 'b'` navigates */
function setup(props: Record<string, unknown> = {}) {
  const page = ref('a')
  const events: string[] = []
  const w = mount(defineComponent({
    setup() {
      return () => h(MRouteTransition, {
        ...props,
        onStart: (p: string) => events.push(`start:${p}`),
        onEnd: (p: string) => events.push(`end:${p}`),
      }, () => h('section', { key: page.value, class: 'page' }, page.value))
    },
  }), { attachTo: document.body, global: { stubs: { transition: false } } })
  return { w, page, events }
}

describe('MRouteTransition', () => {
  it('clips with overflow: clip, so it is not a scroll container that breaks sticky children', () => {
    const { w } = setup()
    const root = w.find('.m3-route-transition')
    expect(root.classes()).toContain('overflow-clip')
    expect(root.classes()).not.toContain('overflow-hidden')
  })

  it('plays the shared preset and removes the old view when it ends', async () => {
    const { w, page, events } = setup()
    page.value = 'b'
    await nextTick()
    expect(w.findAll('.page').map((p) => p.text())).toEqual(['a', 'b'])
    await settle()
    expect(w.findAll('.page').map((p) => p.text())).toEqual(['b'])
    expect(events).toEqual(['start:shared-axis-x', 'end:shared-axis-x'])
  })

  it('every built-in preset plays forward and back and cleans up after itself', async () => {
    for (const name of builtInTransitionPresets) {
      for (const direction of ['forward', 'back'] as const) {
        const { w, page, events } = setup({ preset: name, direction })
        page.value = 'b'
        await nextTick()
        await settle()
        expect(w.findAll('.page').map((p) => p.text()), `${name} ${direction}`).toEqual(['b'])
        const el = w.find('.page').element as HTMLElement
        expect(el.style.zIndex + el.style.visibility + el.style.transformOrigin + el.style.backfaceVisibility, `${name} ${direction}`).toBe('')
        // No tile, door or color layer left behind
        expect(w.find('.m3-route-transition').element.children.length, `${name} ${direction}`).toBe(1)
        expect(events, `${name} ${direction}`).toEqual([`start:${name}`, `end:${name}`])
        w.unmount()
      }
    }
  })

  it('custom presets get the direction and the press point; the shared preset switches at runtime', async () => {
    const seen: PageTransitionContext[] = []
    defineTransitionPreset('spy', { enter: (_el, ctx) => { seen.push(ctx) } })
    const { preset, presets } = useRouteTransition()
    expect(presets.value).toContain('spy')
    preset.value = 'spy'
    const { w, page, events } = setup({ direction: 'back' })
    const root = w.find('.m3-route-transition').element as HTMLElement
    root.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 300, right: 500, bottom: 350, x: 100, y: 50, toJSON() {} }) as DOMRect
    const link = document.createElement('a')
    document.body.append(link)
    link.getBoundingClientRect = () => ({ left: 120, top: 70, width: 80, height: 40, right: 200, bottom: 110, x: 120, y: 70, toJSON() {} }) as DOMRect
    link.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 150, clientY: 90 }))
    page.value = 'b'
    await nextTick()
    await settle()
    expect(events[0]).toBe('start:spy')
    expect(seen[0]!.direction).toBe('back')
    expect(seen[0]!.origin).toEqual({ x: 50, y: 40 })
    expect(seen[0]!.originRect).toEqual({ x: 20, y: 20, width: 80, height: 40 })
  })

  it('reads the direction and meta.transition from the router', async () => {
    const guards: { before?: (to: { meta: object }, from: { meta: object }) => void; after?: () => void } = {}
    const router = { beforeEach: (g: never) => { guards.before = g }, afterEach: (g: never) => { guards.after = g } }
    history.replaceState({ position: 3 }, '')
    const { direction } = useRouteTransition(router as never)
    const { page, events } = setup()

    // Forward to a route with its own transition
    history.replaceState({ position: 4 }, '')
    guards.before!({ meta: { transition: 'cube' } }, { meta: {} })
    expect(direction.value).toBe('forward')
    page.value = 'b'
    await nextTick()
    guards.after!()
    await settle()
    // Back from it: the same preset, reversed
    history.replaceState({ position: 3 }, '')
    guards.before!({ meta: {} }, { meta: { transition: 'cube' } })
    expect(direction.value).toBe('back')
    page.value = 'a'
    await nextTick()
    await settle()
    expect(events).toEqual(['start:cube', 'end:cube', 'start:cube', 'end:cube'])
  })

  it('going back before it ends plays it backward from where it is, on both views', async () => {
    const { w, page, events } = setup({ preset: 'bloom' })
    page.value = 'b'
    await nextTick()
    const [a, b] = w.findAll('.page').map((p) => p.element as HTMLElement)
    const forward = b!.getAnimations()
    // Both views held at 300ms: left running, the leaving one could end on a slow machine before going back
    for (const anim of [...a!.getAnimations(), ...forward]) { anim.pause(); anim.currentTime = 300 }
    page.value = 'a'
    await nextTick()
    // The same animations, now running backward from 300ms
    expect(b!.getAnimations()).toEqual(forward)
    expect(forward.every((a) => a.playbackRate < 0 && Number(a.currentTime) > 250 && Number(a.currentTime) <= 300)).toBe(true)
    // The view coming back starts where the one leaving had got to, not from the start
    const again = w.findAll('.page').find((p) => p.text() === 'a')!.element as HTMLElement
    const back = again.getAnimations()
    expect(back.length).toBeGreaterThan(0)
    expect(back.every((a) => a.playbackRate < 0 && Number(a.currentTime) > 0)).toBe(true)
    await settle()
    expect(w.findAll('.page').map((p) => p.text())).toEqual(['a'])
    expect(events.filter((e) => e.startsWith('end')).length).toBe(2)
  })

  it('going on to another view before it ends plays forward, not back', async () => {
    const { w, page } = setup({ preset: 'bloom' })
    page.value = 'b'
    await nextTick()
    const b = w.findAll('.page').find((p) => p.text() === 'b')!.element as HTMLElement
    b.getAnimations().forEach((a) => { a.pause(); a.currentTime = 300 })
    page.value = 'c'
    await nextTick()
    const all = w.findAll('.page').flatMap((p) => (p.element as HTMLElement).getAnimations())
    expect(all.length).toBeGreaterThan(0)
    expect(all.every((a) => a.playbackRate > 0)).toBe(true)
    await settle()
    expect(w.findAll('.page').map((p) => p.text())).toEqual(['c'])
  })

  it('the view coming in stays on top until the one leaving has ended too', async () => {
    defineTransitionPreset('uneven', {
      enter: (el) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100 }),
      leave: (el) => el.animate([{ opacity: 1 }, { opacity: 0.5 }], { duration: 900 }),
    })
    const { w, page } = setup({ preset: 'uneven' })
    page.value = 'b'
    await nextTick()
    const [a, b] = w.findAll('.page').map((p) => p.element as HTMLElement)
    b!.getAnimations().forEach((x) => x.finish())
    await new Promise((r) => setTimeout(r, 0))
    // The old view still animates: the new one must not drop under it
    expect(b!.style.zIndex).toBe('1')
    a!.getAnimations().forEach((x) => x.finish())
    await settle()
    expect(b!.style.zIndex).toBe('')
  })

  it('going back scrolls the view to where it was left, finished or not; copies keep the scroll', async () => {
    const direction = ref<'forward' | 'back'>('forward')
    const page = ref('list')
    const w = mount(defineComponent({
      setup() {
        return () => h(MRouteTransition, { preset: 'fold', direction: direction.value }, () =>
          h('section', { key: page.value, class: 'page' }, [h('div', { class: 'scroller' }, page.value)]))
      },
    }), { attachTo: document.body, global: { stubs: { transition: false } } })
    const scroller = () => w.findAll('.scroller').map((s) => s.element as HTMLElement)
    scroller()[0]!.scrollTop = 240

    // Forward: the fold's slats are copies of the list, scrolled like it
    page.value = 'detail'
    await nextTick()
    const copies = [...document.querySelectorAll('.scroller')].slice(1) as HTMLElement[]
    expect(copies.some((c) => c.textContent === 'list' && c.scrollTop === 240)).toBe(true)
    await settle()
    // Back, all the way: the list is where it was
    direction.value = 'back'
    page.value = 'list'
    await nextTick()
    await settle()
    expect(scroller()[0]!.scrollTop).toBe(240)

    // Forward again, and back before it ends
    direction.value = 'forward'
    page.value = 'detail'
    await nextTick()
    direction.value = 'back'
    page.value = 'list'
    await nextTick()
    const list = w.findAll('.scroller').find((s) => s.text() === 'list')!.element as HTMLElement
    expect(list.scrollTop).toBe(240)
    await settle()
  })

  it('going back several levels at once finds that view\'s own scroll', async () => {
    const direction = ref<'forward' | 'back'>('forward')
    const page = ref('root')
    const w = mount(defineComponent({
      setup() {
        return () => h(MRouteTransition, { preset: 'fade', direction: direction.value }, () =>
          h('section', { key: page.value, class: 'page' }, [h('div', { class: 'scroller' }, page.value)]))
      },
    }), { attachTo: document.body, global: { stubs: { transition: false } } })
    const shown = () => w.findAll('.scroller').map((s) => s.element as HTMLElement).find((s) => s.textContent === page.value)!
    const go = async (to: string, dir: 'forward' | 'back') => {
      direction.value = dir
      page.value = to
      await nextTick()
      await settle()
    }
    shown().scrollTop = 300
    await go('a', 'forward')
    shown().scrollTop = 120
    await go('b', 'forward')
    await go('root', 'back')
    expect(shown().scrollTop).toBe(300)
    // a was skipped over and opened anew: from the top
    await go('a', 'forward')
    expect(shown().scrollTop).toBe(0)
  })

  it('reduced motion turns every preset into a fade', async () => {
    document.documentElement.dataset.m3Motion = 'reduce'
    const spy = vi.fn()
    defineTransitionPreset('spy', { enter: spy })
    const { page } = setup({ preset: 'spy' })
    page.value = 'b'
    await nextTick()
    await settle()
    expect(spy).not.toHaveBeenCalled()
  })
})
