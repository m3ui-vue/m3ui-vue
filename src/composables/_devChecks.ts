import { toValue } from 'vue'
import { DEV, UNDER_TEST, devWarn } from './_devWarn'
import { defaultLocale } from './useLocale'
import { DEFAULT_GROUPS, type M3ComponentDefaults, type M3Defaults } from './_useDefaults'
import { checkPalette } from './useColorPalette'
import type { M3UIOptions } from '../plugin'

/**
 * The checks createM3UI runs while developing (see `_devWarn.ts`). The ones about the page itself (stylesheets, a
 * second copy of the library) are skipped under a test runner, whose DOM has no stylesheets to find.
 */

const SETUP = 'https://m3ui.dev/getting-started/setup'

// A second copy of the library (two versions in node_modules, or the app's bundler resolving it twice) splits the
// theme, palette, modal stacking and locale state in two. Marked when this module loads: a second copy finds the mark
const MARK = Symbol.for('m3ui-vue.loaded')
const marks = globalThis as Record<symbol, unknown>
const loadedTwice = DEV && typeof window !== 'undefined' && marks[MARK] === true
if (DEV && typeof window !== 'undefined') marks[MARK] = true

/** The library loaded twice in this page */
export function checkSingleCopy(twice = loadedTwice) {
  if (!twice) return
  devWarn('createM3UI', "@m3ui-vue/m3ui-vue is loaded twice in this page, so its theme, palette, dialogs' stacking and language state is split between the copies. Check for two versions (`pnpm why @m3ui-vue/m3ui-vue`) or a bundler alias resolving it twice")
}

/** theme.css and the component stylesheet, read off the page's own custom properties */
export function checkStylesheets(root: Element = document.documentElement) {
  const css = getComputedStyle(root)
  if (!css.getPropertyValue('--color-primary').trim()) {
    devWarn('createM3UI', `the theme stylesheet isn't loaded: components have no colors, shapes or type scale. Add \`@import '@m3ui-vue/m3ui-vue/theme';\` to your main CSS, after \`@import 'tailwindcss';\` (${SETUP})`)
  } else if (!css.getPropertyValue('--m3-styles').trim()) {
    devWarn('createM3UI', `the component stylesheet isn't loaded: transitions, ripples and some layouts are missing. Add \`@import '@m3ui-vue/m3ui-vue/styles';\` to your main CSS (${SETUP})`)
  }
}

/** Locale keys the library doesn't have: a typo, or a key renamed in a newer version */
export function checkLocaleKeys(locale: Record<string, unknown> | undefined) {
  if (!DEV || !locale) return
  const unknown = Object.keys(locale).filter((k) => !(k in defaultLocale))
  if (!unknown.length) return
  const shown = unknown.slice(0, 5).map((k) => `"${k}"`).join(', ') + (unknown.length > 5 ? ` and ${unknown.length - 5} more` : '')
  devWarn('createM3UI', `the locale has keys the library doesn't use: ${shown}. Built-in text keeps its default for the key it meant (a typo?)`)
}

// The props each component lets `defaults` set, at runtime (M3ComponentDefaults is only a type). The checks below
// make the type fail to compile when a component or prop is added there and not here
const CONFIGURABLE = {
  MButton: ['morph'],
  MIconButton: ['morph', 'vibrant'],
  MMenu: ['variant'],
  MContextMenu: ['variant'],
  MTextField: ['tonal'],
  MNumberField: ['tonal', 'localized'],
  MMaskField: ['tonal'],
  MDurationField: ['tonal'],
  MPhoneInput: ['tonal'],
  MPinInput: ['tonal'],
  MTagInput: ['tonal'],
  MDatePicker: ['tonal', 'monthPicker'],
  MDateRangePicker: ['tonal', 'monthPicker'],
  MDatePickerModal: ['monthPicker'],
  MDatePickerInline: ['monthPicker'],
  MTimePicker: ['tonal', 'vibrant'],
  MColorPicker: ['tonal'],
  MSelect: ['tonal', 'expressiveMenu'],
  MMultiSelect: ['tonal', 'expressiveMenu'],
  MAutocomplete: ['tonal', 'expressiveMenu'],
  MMultiAutocomplete: ['tonal', 'expressiveMenu'],
  MCascader: ['tonal', 'expressiveMenu'],
  MTreeSelect: ['tonal', 'expressiveMenu'],
  MFormRenderer: ['tonal'],
  MPropertyGrid: ['tonal'],
  MTimePickerModal: ['vibrant'],
  MTimePickerInline: ['vibrant'],
  MTimeScroll: ['vibrant'],
  MFloorPlanInspector: ['tonal'],
  MTable: ['variant'],
  MDataTable: ['variant'],
  MVirtualTable: ['variant'],
  MTreeTable: ['variant'],
  MPrice: ['currency', 'currencyDisplay', 'trimZeros'],
  MBadge: ['max'],
  MCalendar: ['variant'],
  MScheduler: ['variant'],
  MCodeEditor: ['variant'],
  MJsonEditor: ['variant'],
  MDiffViewer: ['variant'],
  MJsonViewer: ['variant'],
  MTerminal: ['variant'],
  MLogViewer: ['variant'],
  MRichTextEditor: ['variant'],
  MSpreadsheet: ['variant'],
  MMarkdown: ['variant'],
  MFlowNode: ['expressive'],
  MFlowHandle: ['expressive'],
  MExpansionPanel: ['variant'],
} as const satisfies { [C in keyof M3ComponentDefaults]-?: readonly (keyof NonNullable<M3ComponentDefaults[C]>)[] }

// Every prop of M3ComponentDefaults listed above: a prop missing from a list leaves its component's entry non-never
type Missing = { [C in keyof typeof CONFIGURABLE]: Exclude<keyof NonNullable<M3ComponentDefaults[C]>, (typeof CONFIGURABLE)[C][number]> }
const everyPropListed: { [C in keyof Missing]: never } = null as unknown as Missing
void everyPropListed

const GROUP_PROPS: Record<string, readonly string[]> = Object.fromEntries(Object.keys(DEFAULT_GROUPS).map((g) => [g, ['tonal']]))

/** `defaults` entries no component reads: an unknown component or group, or a prop it can't take app-wide */
export function checkDefaults(defaults: M3Defaults | undefined) {
  if (!DEV || !defaults) return
  const lists = CONFIGURABLE as Record<string, readonly string[]>
  for (const [name, props] of Object.entries(defaults)) {
    const allowed = lists[name] ?? GROUP_PROPS[name]
    if (!allowed) {
      devWarn('createM3UI', `\`defaults\` has an entry for "${name}", which takes no app-wide defaults (see the Setup page's "Global defaults" table: ${SETUP})`)
      continue
    }
    for (const prop of Object.keys((props ?? {}) as object)) {
      if (!allowed.includes(prop)) devWarn('createM3UI', `\`defaults.${name}.${prop}\` isn't read: ${name} takes ${allowed.map((p) => `\`${p}\``).join(', ')} app-wide`)
    }
  }
}

/** Everything createM3UI checks when it's installed */
export function runInstallChecks(options: M3UIOptions) {
  checkLocaleKeys(toValue(options.locale) as Record<string, unknown> | undefined)
  checkDefaults(toValue(options.defaults))
  if (typeof window === 'undefined' || UNDER_TEST) return
  checkSingleCopy()
  // Stylesheets (and a palette's own CSS) may still be loading while the app boots: look once the page has loaded
  const later = () => setTimeout(() => {
    checkStylesheets()
    if (options.palette) checkPalette('createM3UI', options.palette)
  }, 0)
  if (document.readyState === 'complete') later()
  else window.addEventListener('load', later, { once: true })
}
