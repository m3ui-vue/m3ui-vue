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

  it('no focus state layer is painted as a plain focus-visible tint (m3-focus-layer: drops it under the ring)', () => {
    const dir = resolve(__dirname, '../components')
    const tints: string[] = []
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.vue'))) {
      const src = readFileSync(resolve(dir, f), 'utf8')
      for (const m of src.match(/(?<![\w-])focus-visible:bg-[^\s'"`]+\/10\b/g) ?? []) tints.push(`${f}: ${m}`)
      // a tint row converted to m3-focus-layer: needs the ring itself
      if (/m3-focus-layer:bg-/.test(src)) expect(/data-m3-inset-ring="self"|focus-visible:outline-secondary/.test(src), f).toBe(true)
    }
    expect(tints).toEqual([])
    expect(insetBlock).toContain("@custom-variant m3-focus-layer (&:focus-visible:not(:where([data-m3-focus='inset'] *)))")
  })

  it('every focus ring a component draws in its own <style> follows the mode', () => {
    const dir = resolve(__dirname, '../components')
    // SVG shapes (no outline/box-shadow on them: they restroke) and a signature field's border tint
    const exempt = [
      '.m3-body-map__region:focus-visible', '.m3-odontogram__tooth:focus-visible .m3-odontogram__number-bg', '.m3-pdf-sign-filled:focus-visible',
      '.m3-complex-hit:focus-visible', '.m3-geo-hit:focus-visible', '.m3-graph-node:focus-visible .m3-graph-disc',
      '.m3-automaton-edge:focus-visible .m3-automaton-line', '.m3-automaton-node:focus-visible .m3-automaton-ring',
      '.m3-chart-mark:focus-visible .m3-chart-focus', '.m3-chart-mark:focus-visible .m3-chart-ring:not([stroke])', '.m3-chart-mark:focus-visible .m3-chart-ring[stroke]',
      '.m3-image-annotator-shape:focus-visible .m3-image-annotator-halo',
    ]
    const missing: string[] = []
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.vue'))) {
      const style = readFileSync(resolve(dir, f), 'utf8').split(/<style[^>]*>/)[1] ?? ''
      for (const rule of style.match(/[^{}]*:focus-visible[^{}]*\{/g) ?? []) {
        for (const sel of rule.replace('{', '').split(',').map((s) => s.trim()).filter((s) => s.includes(':focus-visible'))) {
          if (!exempt.includes(sel) && !insetBlock.includes(sel)) missing.push(`${f}: ${sel}`)
        }
      }
    }
    expect(missing).toEqual([])
  })

  it('subtracts the element\'s own border from the inner stroke (Compose draws both from the edge)', () => {
    expect(insetBlock).toMatch(/@property --m3-inset-ring-border \{[^}]*inherits: false/)
    for (const [cls, px] of [['border', 1], ['border-2', 2], ['border-3', 3], ['border-4', 4]] as const) {
      expect(insetBlock).toContain(`:where(.${cls}) { --m3-inset-ring-border: ${px}px; }`)
    }
  })

  it('shrinks the ring out with FastEffects on blur, from the colors and border it had', async () => {
    const { installFocusRingExit } = await import('../composables/_focusRingExit')
    installFocusRingExit()
    document.documentElement.dataset.m3Focus = 'inset'
    const btn = document.createElement('button')
    btn.style.setProperty('--m3-inset-ring-border', '1px')
    document.body.append(btn)
    const calls: { frames: Keyframe[]; opts: KeyframeAnimationOptions }[] = []
    btn.animate = ((frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      calls.push({ frames, opts })
      return { finished: Promise.resolve(), cancel() {}, playState: 'running' } as unknown as Animation
    }) as typeof btn.animate
    const original = document.getAnimations
    document.getAnimations = () => [{ animationName: 'm3-focus-ring-in', effect: { target: btn } }] as unknown as Animation[]
    try {
      btn.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      document.getAnimations = () => []
      btn.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    } finally {
      document.getAnimations = original
      btn.remove()
    }
    expect(calls).toHaveLength(1)
    const { frames, opts } = calls[0]!
    expect(frames[0]).toMatchObject({ outlineStyle: 'solid', outlineWidth: '2px', outlineOffset: '-2px' })
    expect(String(frames[0]!.boxShadow)).toMatch(/^inset 0 0 0 3px /)
    expect(frames.at(-1)).toMatchObject({ outlineWidth: '0px' })
    expect(String(frames.at(-1)!.boxShadow)).toMatch(/^inset 0 0 0 0px /)
    const expected = sampleSpring(1, 0, 0, motionSprings.standard.fastEffects, 0.002)
    expect(frames).toHaveLength(expected.length)
    expect(opts.duration).toBeCloseTo(((expected.length - 1) * 1000) / 60)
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
