// Compose's expressiveLightColorScheme() (ColorScheme.kt, MaterialExpressiveTheme's default): lightColorScheme()
// with onPrimaryContainer/onSecondaryContainer/onTertiaryContainer/onErrorContainer at PaletteTokens.*30 instead
// of the baseline's *10. Seed schemes from material-color-utilities' newer spec already have tone 30. Opt-in through data-m3-color-scheme="expressive" on <html> (createM3UI({ colorScheme })).
import { describe, it, expect, afterEach } from 'vitest'
import { createApp } from 'vue'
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
})
