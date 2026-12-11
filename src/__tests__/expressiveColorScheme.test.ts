// Compose's expressiveLightColorScheme() (ColorScheme.kt, MaterialExpressiveTheme's default): lightColorScheme()
// with onPrimaryContainer/onSecondaryContainer/onTertiaryContainer/onErrorContainer at PaletteTokens.*30 instead
// of the baseline's *10. Seed schemes from material-color-utilities' newer spec already have tone 30. Opt-in through data-m3-color-scheme="expressive" on <html> (createM3UI({ colorScheme })).
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createApp } from 'vue'
import { mount } from '@vue/test-utils'
import MScheme from '../components/MScheme.vue'
import { palettes } from '../composables/useColorPalette'
import fs from 'node:fs'
import path from 'node:path'
import { generateScheme, schemeToCss } from '../composables/dynamicColor'
import { createM3UI } from '../plugin'

const html = document.documentElement
afterEach(() => {
  delete html.dataset.m3ColorScheme
  html.removeAttribute('data-contrast')
  html.classList.remove('dark')
  document.head.querySelectorAll('style[data-test-expressive]').forEach((s) => s.remove())
})

describe('expressive light color scheme', () => {
  it('createM3UI({ colorScheme: "expressive" }) marks <html>', () => {
    createApp({}).use(createM3UI({ colorScheme: 'expressive' }))
    expect(html.dataset.m3ColorScheme).toBe('expressive')
  })

  it('theme.css moves the on-*-container roles to tone 30, light and standard contrast only', () => {
    const css = fs.readFileSync(path.join(__dirname, '../styles/theme.css'), 'utf8')
    const rule = css.match(/:root\[data-m3-color-scheme='expressive'\][^{]*\{[^}]*\}/)?.[0]
    expect(rule).toBeTruthy()
    const style = document.createElement('style')
    style.dataset.testExpressive = ''
    // The baseline's own values (theme.css @theme): on-primary-container is Primary10, the fixed variant Primary30
    style.textContent = `:root { --color-on-primary-container: #21005d; --color-on-primary-fixed-variant: #4f378b;
      --color-on-error-container: #410e0b; }\n${rule}`
    document.head.appendChild(style)
    const role = (name: string) => getComputedStyle(html).getPropertyValue(`--color-${name}`).trim().toLowerCase()
    expect(role('on-primary-container')).toBe('#21005d')
    html.dataset.m3ColorScheme = 'expressive'
    expect(role('on-primary-container')).toBe('#4f378b')
    expect(role('on-error-container')).toBe('#8c1d18')
    html.classList.add('dark')
    expect(role('on-primary-container')).toBe('#21005d')
    html.classList.remove('dark')
    html.setAttribute('data-contrast', 'high')
    expect(role('on-primary-container')).toBe('#21005d')
  })

  it('a generated scheme (already tone 30 in material-color-utilities) keeps its own roles', async () => {
    // Fidelity: on-primary-container is picked against its container (the seed), tone 30 would be unreadable there
    const scheme = await generateScheme('#6750A4', { variant: 'fidelity' })
    const rule = fs.readFileSync(path.join(__dirname, '../styles/theme.css'), 'utf8')
      .match(/:root\[data-m3-color-scheme='expressive'\][^{]*\{[^}]*\}/)![0]
    const style = document.createElement('style')
    style.dataset.testExpressive = ''
    style.textContent = `${rule}\n${schemeToCss(scheme, 'seed')}`
    document.head.appendChild(style)
    html.setAttribute('data-palette', 'seed')
    html.dataset.m3ColorScheme = 'expressive'
    const role = (name: string) => getComputedStyle(html).getPropertyValue(`--color-${name}`).trim().toLowerCase()
    expect(role('on-primary-container')).toBe(scheme.light['on-primary-container'])
    expect(role('on-error-container')).toBe(scheme.light['on-error-container'])
    html.removeAttribute('data-palette')
  })

  // A library plus: success, warning and info aren't Compose roles. Their on-*-container follows the expressive scheme
  // to tone 30 of the same custom-color palette, which is the dark scheme's *-container.
  const themeCss = () => fs.readFileSync(path.join(__dirname, '../styles/theme.css'), 'utf8')
  const palettesCss = () => fs.readFileSync(path.join(__dirname, '../styles/palettes.css'), 'utf8')
  const expressiveRule = () => themeCss().match(/:root\[data-m3-color-scheme='expressive'\][^{]*\{[^}]*\}/)![0]
  const on = ":root[data-m3-color-scheme='expressive']:not(.dark):not([data-contrast])"
  const status = ['success', 'warning', 'info'] as const
  const addStyle = (text: string) => {
    const style = document.createElement('style')
    style.dataset.testExpressive = ''
    style.textContent = text
    document.head.appendChild(style)
  }
  const role = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(`--color-${name}`).trim().toLowerCase()
  const block = (css: string, sel: string) => {
    const start = css.indexOf(sel)
    return start < 0 ? '' : css.slice(start, css.indexOf('}', start) + 1)
  }
  const value = (b: string, name: string) => b.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1].toLowerCase()

  it('the baseline status on-*-container roles go to tone 30 (light, standard contrast)', () => {
    addStyle(`:root { --color-on-success-container: #0d3311; --color-on-warning-container: #281900;
      --color-on-info-container: #001d32; }\n${expressiveRule()}`)
    html.dataset.m3ColorScheme = 'expressive'
    // Tone 30 of the M3 custom-color palettes of #2e7d32, #ffb300 and #0288d1 (material-color-utilities)
    expect(role(html, 'on-success-container')).toBe('#005312')
    expect(role(html, 'on-warning-container')).toBe('#604100')
    expect(role(html, 'on-info-container')).toBe('#004a75')
    html.classList.add('dark')
    expect(role(html, 'on-warning-container')).toBe('#281900')
    html.classList.remove('dark')
    html.setAttribute('data-contrast', 'medium')
    expect(role(html, 'on-info-container')).toBe('#001d32')
  })

  it('every palette with its own status colors has an expressive rule at tone 30 (its dark *-container)', () => {
    const css = palettesCss()
    let checked = 0
    for (const p of palettes) {
      const light = block(css, `[data-palette='${p.id}'] {`)
      if (!light.includes('--color-on-success-container')) continue
      const dark = block(css, `[data-palette='${p.id}'].dark {`)
      const rule = block(css, `${on}[data-palette='${p.id}'],\n${on} [data-palette='${p.id}']:not(.dark) {`)
      expect(rule, p.id).toBeTruthy()
      for (const c of status) {
        expect(value(rule, `on-${c}-container`), `${p.id} ${c}`).toBe(value(dark, `${c}-container`))
        expect(value(rule, `on-${c}-container`)).not.toBe(value(light, `on-${c}-container`))
      }
      checked++
    }
    expect(checked).toBe(38)
  })

  it('a palette on <html> and on a nested element (MScheme palette) gets its own tone-30 status roles', () => {
    const css = palettesCss()
    const teal = block(css, "[data-palette='teal'] {")
    addStyle(`${expressiveRule()}\n${teal}\n${block(css, "[data-palette='blue'] {")}
      ${block(css, `${on}[data-palette='teal'],`)}\n${block(css, `${on}[data-palette='blue'],`)}`)
    const tealDark = block(css, "[data-palette='teal'].dark {")
    const blueDark = block(css, "[data-palette='blue'].dark {")
    html.setAttribute('data-palette', 'teal')
    const child = document.createElement('div')
    child.setAttribute('data-palette', 'blue')
    document.body.appendChild(child)
    try {
      expect(role(html, 'on-success-container')).toBe(value(teal, 'on-success-container'))
      html.dataset.m3ColorScheme = 'expressive'
      for (const c of status) {
        expect(role(html, `on-${c}-container`), c).toBe(value(tealDark, `${c}-container`))
        expect(role(child, `on-${c}-container`), c).toBe(value(blueDark, `${c}-container`))
      }
    } finally {
      child.remove()
      html.removeAttribute('data-palette')
    }
  })

  it('a generated scheme puts its status on-*-container at tone 30 under the expressive scheme', async () => {
    const scheme = await generateScheme('#386A20')
    for (const c of status) expect(scheme.expressiveLight?.[`on-${c}-container`], c).toBe(scheme.dark[`${c}-container`])
    addStyle(schemeToCss(scheme, 'seed'))
    html.setAttribute('data-palette', 'seed')
    try {
      expect(role(html, 'on-info-container')).toBe(scheme.light['on-info-container'])
      html.dataset.m3ColorScheme = 'expressive'
      for (const c of status) expect(role(html, `on-${c}-container`), c).toBe(scheme.dark[`${c}-container`])
      html.setAttribute('data-contrast', 'high')
      expect(role(html, 'on-info-container')).toBe(scheme.light['on-info-container'])
    } finally {
      html.removeAttribute('data-palette')
    }
  })

  it('MScheme with a seed follows the expressive scheme for the status roles', async () => {
    const scheme = await generateScheme('#c83228')
    html.dataset.m3ColorScheme = 'expressive'
    const wrapper = mount(MScheme, { props: { seed: '#c83228' } })
    const el = wrapper.element as HTMLElement
    try {
      await vi.waitFor(() => expect(el.style.getPropertyValue('--color-on-success-container')).toBe(scheme.dark['success-container']))
      delete html.dataset.m3ColorScheme
      await vi.waitFor(() => expect(el.style.getPropertyValue('--color-on-success-container')).toBe(scheme.light['on-success-container']))
    } finally {
      wrapper.unmount()
    }
  })
})
