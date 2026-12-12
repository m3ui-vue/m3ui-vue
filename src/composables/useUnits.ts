import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useLocale } from './useLocale'
import {
  bestUnit, convertAll, convertUnit, findUnit, formatNumber, formatUnit, parseQuantity, unitCategories, units, unitsOf,
  type UnitCategory, type UnitDef, type UnitFormatOptions,
} from './units'

export interface UseUnitsOptions {
  /** BCP-47 language for formatting; defaults to the app's locale (`createM3UI({ locale })`) */
  locale?: MaybeRefOrGetter<string | undefined>
  /** How units read by default: `short` (5 km), `long` (5 kilometers) or `narrow` (5km) */
  unitDisplay?: MaybeRefOrGetter<UnitFormatOptions['unitDisplay']>
}

/**
 * Unit conversion with formatting in the app's language: lengths, masses, volumes, temperatures, times, speeds,
 * areas and data sizes. The engine (`convertUnit`, `formatUnit`, `bestUnit`, `parseQuantity`) is plain functions
 * exported beside it; this composable binds them to the app's locale.
 *
 * ```ts
 * const { convert, format, formatAs, best } = useUnits()
 * convert(10, 'km', 'mi')          // 6.21371…
 * formatAs(72, 'degF', 'degC')     // "22.22°C"
 * format(best(1500, 'm'))          // "1.5 km"
 * ```
 */
export function useUnits(options: UseUnitsOptions = {}) {
  const t = useLocale()
  const lang = computed(() => toValue(options.locale) ?? t.lang)
  const opts = (o: UnitFormatOptions = {}): UnitFormatOptions => ({ locale: lang.value, unitDisplay: toValue(options.unitDisplay), ...o })

  /** A value with its unit (or a `{ value, unit }` from `best`/`parse`) in the app's language */
  function format(value: number | { value: number; unit: UnitDef }, unit?: string | UnitDef | UnitFormatOptions, o?: UnitFormatOptions): string {
    if (typeof value === 'object') return formatUnit(value.value, value.unit, opts(unit as UnitFormatOptions | undefined))
    return formatUnit(value, unit as string | UnitDef, opts(o))
  }

  /** Converts and formats in one go */
  function formatAs(value: number, from: string | UnitDef, to: string | UnitDef, o?: UnitFormatOptions): string {
    return formatUnit(convertUnit(value, from, to), to, opts(o))
  }

  return {
    /** The language used for formatting */
    lang,
    convert: convertUnit,
    convertAll,
    best: bestUnit,
    parse: parseQuantity,
    find: findUnit,
    format,
    formatAs,
    /** A plain number in the app's language */
    formatNumber: (value: number, o?: UnitFormatOptions) => formatNumber(value, opts(o)),
    units,
    unitsOf: (category: UnitCategory) => unitsOf(category),
    categories: unitCategories,
  }
}
