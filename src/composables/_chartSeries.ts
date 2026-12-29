// Internal: what the plain SVG charts (MSankey, MTreemap, MSunburst, MFunnel, MHeatmap, MActivityRings) share for
// coloring their data. Colors are M3 role names or any CSS color, as everywhere else in the library.
import { colorOf, contentRoleFor } from './_colorRole'

/** The roles a chart hands out, in order, to the items that don't name a color */
export const SERIES_ROLES = [
  'primary', 'tertiary', 'secondary', 'primary-container', 'tertiary-container', 'secondary-container',
] as const

/** The color of item `index`: its own, or the next role of `palette` */
export function seriesColor(index: number, own?: string | null, palette: readonly string[] = SERIES_ROLES): string {
  const list = palette.length ? palette : SERIES_ROLES
  return own || list[((index % list.length) + list.length) % list.length]!
}

/** `color` as CSS, and the color of a text set on it (`on-surface` for a color that isn't a theme role) */
export function seriesStyle(color: string): { fill: string; content: string } {
  return { fill: colorOf(color)!, content: colorOf(contentRoleFor(color) ?? 'on-surface')! }
}
