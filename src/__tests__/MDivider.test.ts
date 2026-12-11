import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MDivider from '../components/MDivider.vue'

const line = (props: Record<string, unknown>) => mount(MDivider, { props }).find('[data-line]').element as HTMLElement

describe('MDivider', () => {
  it('is 1px of outline-variant by default (DividerTokens)', () => {
    const s = line({}).style
    expect(s.height).toBe('1px')
    expect(s.background).toContain('var(--color-outline-variant')
  })

  it('takes a thickness and a color (HorizontalDivider/VerticalDivider params)', () => {
    const s = line({ thickness: 2, color: 'primary' }).style
    expect(s.height).toBe('2px')
    expect(s.background).toContain('var(--color-primary')
    expect(line({ color: '#ff0000' }).style.background).toMatch(/#ff0000|rgb\(255, 0, 0\)/)
    const v = line({ vertical: true, thickness: 3 })
    expect(v.style.width).toBe('3px')
    expect(v.getAttribute('aria-orientation')).toBe('vertical')
  })

  it('draws a wave masked over the line color when wavy', () => {
    const el = line({ wavy: true })
    // 2 × amplitude 3 + thickness 1
    expect(el.style.height).toBe('7px')
    const mask = el.style.getPropertyValue('mask-image') || el.style.getPropertyValue('-webkit-mask-image')
    const svg = decodeURIComponent(mask)
    // One 40px tile, the wave drawn a wavelength past each side, Compose's quadratic half-waves
    expect(svg).toContain('width="40" height="7"')
    expect(svg).toMatch(/d="M-40,3\.5Q/)
  })

  it('runs vertically: tile across x, repeating down', () => {
    const el = line({ wavy: true, vertical: true, wavelength: 20, amplitude: 2 })
    expect(el.style.width).toBe('5px')
    const svg = decodeURIComponent(el.style.getPropertyValue('mask-image') || el.style.getPropertyValue('-webkit-mask-image'))
    expect(svg).toContain('width="5" height="20"')
    expect(svg).toMatch(/d="M2\.5,-20Q/)
  })

  it('animates only when asked', () => {
    expect(line({ wavy: true }).classList.contains('m3-divider-wave-animated')).toBe(false)
    expect(line({ wavy: true, animated: true }).classList.contains('m3-divider-wave-animated')).toBe(true)
    expect(line({ animated: true }).classList.contains('m3-divider-wave-animated')).toBe(false)
  })

  it('vertical: no self-stretch utility on the root, so a consumer self-center wins', () => {
    const el = mount(MDivider, { props: { vertical: true }, attrs: { class: 'h-6 self-center' } }).element as HTMLElement
    expect(el.classList.contains('self-stretch')).toBe(false)
    expect(el.classList.contains('m3-divider-vertical')).toBe(true)
  })
})
