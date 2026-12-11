import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { createApp, defineComponent, h, withDirectives } from 'vue'
import { createM3UI } from '../plugin'
import { vFocusRing } from '../directives/vFocusRing'
import { motionSprings } from '../composables/motion'
import { sampleSpring } from '../composables/_springAnimation'
import MCheckbox from '../components/MCheckbox.vue'
import MRadio from '../components/MRadio.vue'
import MSwitch from '../components/MSwitch.vue'
import MNavigationBar from '../components/MNavigationBar.vue'

const css = readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8')
const insetBlock = css.slice(css.indexOf('/* Inset focus ring'))
const esc = (cls: string) => cls.replace(/[:[\].]/g, (c) => `\\${c}`)

describe('inset focus ring (Compose InsetFocusRingThemeConfiguration)', () => {
  afterEach(() => { delete document.documentElement.dataset.m3Focus })

  it('createM3UI({ focusRing: "inset" }) turns it on for the page; the default leaves it off', () => {
    createApp({ render: () => null }).use(createM3UI())
    expect(document.documentElement.dataset.m3Focus).toBeUndefined()
    createApp({ render: () => null }).use(createM3UI({ focusRing: 'inset' }))
    expect(document.documentElement.dataset.m3Focus).toBe('inset')
  })

  it('draws Ripple.kt\'s strokes: outer 2dp secondary at the edge, inner to 4dp in onSecondary', () => {
    expect(insetBlock).toContain('outline: 2px solid var(--m3-focus-ring-color, var(--color-secondary))')
    expect(insetBlock).toContain('outline-offset: -2px')
    expect(insetBlock).toMatch(/inset 0 0 0 calc\(4px - var\(--m3-inset-ring-border, 0px\)\) var\(--m3-focus-ring-inner-color, var\(--color-on-secondary\)\)/)
  })

  it('grows in with FastSpatial of each motion scheme (the linear() curves match sampleSpring)', () => {
    for (const scheme of ['standard', 'expressive'] as const) {
      const samples = sampleSpring(0, 1, 0, motionSprings[scheme].fastSpatial, 0.002)
      const curve = `linear(${samples.map((x) => +x.toFixed(3)).join(', ')})`
      expect(insetBlock).toContain(curve)
      expect(insetBlock).toContain(`--m3-focus-ring-duration: ${Math.round(((samples.length - 1) * 1000) / 60)}ms`)
    }
  })

  it('covers every focus indicator utility the components use', () => {
    const dir = resolve(__dirname, '../components')
    const used = new Set<string>()
    const pattern = /(?:enabled:|group-|peer-|has-\[button:focus-visible\]:)?focus-visible:(?:outline-secondary|before:opacity-\[0\.1\]|opacity-\[0\.1\]|opacity-10)|has-\[button:focus-visible\]:outline-secondary/g
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.vue'))) {
      for (const m of readFileSync(resolve(dir, f), 'utf8').match(pattern) ?? []) used.add(m)
    }
    expect(used.size).toBeGreaterThan(4)
    for (const cls of used) expect(insetBlock, cls).toContain(`.${esc(cls)}`)
  })

  it('v-focus-ring takes the inner stroke color', () => {
    const w = mount(defineComponent({
      setup: () => () => withDirectives(h('div', { tabindex: 0 }), [[vFocusRing, { innerColor: 'white' }]]),
    }))
    expect((w.element as HTMLElement).style.getPropertyValue('--m3-focus-ring-inner-color')).toBe('white')
  })

  it('puts the ring where Compose does: checkbox 40dp box at 25%, radio circle, switch track, nav bar indicator', () => {
    const cb = mount(MCheckbox, { props: { modelValue: false, label: 'a' } })
    expect(cb.find('[data-m3-inset-ring="peer"]').classes()).toContain('rounded-[25%]')
    expect(cb.find('[data-m3-inset-ring="off"]').exists()).toBe(true)
    const radio = mount(MRadio, { props: { modelValue: 'a', value: 'a', label: 'a' } })
    expect(radio.find('[data-m3-inset-ring="peer"]').classes()).toContain('rounded-full')
    const sw = mount(MSwitch, { props: { modelValue: false } })
    const track = sw.find('[data-m3-inset-ring="has"]')
    expect(track.find('input').exists()).toBe(true)
    expect(sw.find('[data-m3-inset-ring="off"]').exists()).toBe(true)
    const bar = mount(MNavigationBar, { props: { modelValue: 'a', items: [{ value: 'a', label: 'A', icon: 'home' }] } })
    expect(bar.find('[data-m3-inset-ring="group"]').exists()).toBe(true)
  })
})
