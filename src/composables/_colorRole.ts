// Color props across the library take an M3 role name (read from the theme's token, so it follows the scheme and
// palette) or any CSS color. Shared by the components with Compose-style `containerColor` / `contentColor` props.

const ROLE =
  /^(on-)?(primary|secondary|tertiary|error|success|info|warning)(-container|-fixed|-fixed-dim|-fixed-variant)?$|^(on-)?(surface|background)(-variant)?$|^surface-(dim|bright|container(-lowest|-low|-high|-highest)?)$|^(outline(-variant)?|scrim|shadow|inverse-surface|inverse-on-surface|inverse-primary)$/

/** Whether `c` names an M3 color role (`surface-container`, `on-primary`…) */
export function isColorRole(c: string): boolean {
  return ROLE.test(c.trim())
}

/** A role name becomes its theme token (`var(--color-<role>)`); anything else is used as the CSS color it is */
export function colorOf(c?: string | null): string | undefined {
  if (!c) return undefined
  return isColorRole(c) ? `var(--color-${c.trim()})` : c
}

/**
 * Compose's `contentColorFor(containerColor)`: the role meant to sit on a role container (`primary` → `on-primary`,
 * any surface → `on-surface`, `surface-variant` → `on-surface-variant`, `inverse-surface` → `inverse-on-surface`).
 * Undefined for a color that isn't a theme role: Compose then keeps the current LocalContentColor, i.e. inherits.
 */
export function contentRoleFor(container?: string | null): string | undefined {
  if (!container) return undefined
  const c = container.trim()
  if (!isColorRole(c) || c.startsWith('on-')) return undefined
  if (c === 'inverse-surface') return 'inverse-on-surface'
  if (c === 'inverse-primary') return 'primary'
  if (c === 'surface-variant') return 'on-surface-variant'
  if (c === 'background') return 'on-background'
  if (c === 'surface' || c.startsWith('surface-')) return 'on-surface'
  const m = /^(primary|secondary|tertiary|error|success|info|warning)(-container|-fixed|-fixed-dim)?$/.exec(c)
  if (!m) return undefined
  // Fixed and fixed-dim both carry on-*-fixed content (ColorScheme.contentColorFor)
  return `on-${m[1]}${m[2] === '-container' ? '-container' : m[2] ? '-fixed' : ''}`
}

/**
 * The inline style of a container that takes Compose's `containerColor` and `contentColor`: the background, and the
 * content color as both `color` and `--m3-content-color` (the web's LocalContentColor, which MIconButton and the
 * other standard-colored pieces read). Without `contentColor` it follows `contentColorFor(containerColor)`; with
 * neither, nothing is set and the component's defaults stay.
 */
export function containerColorStyle(containerColor?: string | null, contentColor?: string | null): Record<string, string> {
  const style: Record<string, string> = {}
  const bg = colorOf(containerColor)
  if (bg) style.backgroundColor = bg
  const fg = colorOf(contentColor ?? contentRoleFor(containerColor))
  if (fg) {
    style.color = fg
    style['--m3-content-color'] = fg
  }
  return style
}

/** The roles a row of segments cycles through when a segment names no color (MMeterGroup, MBudgetBar) */
export const SEGMENT_ROLES = ['primary', 'tertiary', 'secondary', 'error', 'success'] as const

/** Segment `i`'s color: its own (a role or CSS color), else the next of `SEGMENT_ROLES` */
export function segmentColor(color: string | undefined, i: number): string {
  return colorOf(color ?? SEGMENT_ROLES[i % SEGMENT_ROLES.length])!
}

const KEY_ROLE = /^(primary|secondary|tertiary|error|success|info|warning)$/

/**
 * A color prop drawn as a tonal surface: a key role as its container pair (`tertiary` → `tertiary-container` with
 * `on-tertiary-container` content), any other role as it is (with its content role), a CSS color with white content
 */
export function tonalStyle(color: string): Record<string, string> {
  const c = color.trim()
  if (KEY_ROLE.test(c)) return containerColorStyle(`${c}-container`)
  return isColorRole(c) ? containerColorStyle(c) : containerColorStyle(c, '#fff')
}
