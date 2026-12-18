// @m3ui-vue/m3ui-vue/color — dynamic color without Vue or the DOM: schemes and palette stylesheets from a seed
// color, usable in Node (build scripts, `pnpm create @m3ui-vue palette`). The same functions are in the main entry.
export { generateScheme, schemeToCss, paletteCss, schemeRoles, statusColors, seedFromPixels } from './composables/dynamicColor'
export type { SchemeVariant, SeedOptions, GeneratedScheme, PaletteCssOptions } from './composables/dynamicColor'
