import { getCurrentInstance, inject, isRef, toValue, watch, type ComponentInternalInstance, type InjectionKey, type MaybeRef } from 'vue'

/**
 * App-wide component defaults (`createM3UI({ defaults, expressive })`). Each wired prop's `withDefaults` entry is a
 * factory calling `globalDefault()`, so the lookup runs only when the consumer didn't pass the prop: an explicit prop
 * always wins. Then, in order: the component's own entry in `defaults`, its group's (`fields`), the `expressive`
 * shorthand, and the component's own default. Without the plugin it's just the component's own default.
 */

type TonalDefaults = {
  /** M3 Expressive's tonal field (Compose's `roundedShape` + `tonalColors()`) */
  tonal?: boolean
}
type SelectDefaults = TonalDefaults & {
  /** The docked list in M3 Expressive's look (already the default) */
  expressiveMenu?: boolean
}
type DateDefaults = {
  /** The month grid next to the year grid (not in M3) */
  monthPicker?: boolean
}
type MenuDefaults = { variant?: 'standard' | 'expressive' }
type VibrantDefaults = { vibrant?: boolean }
type TableDefaults = { variant?: 'standard' | 'expressive' | 'expressive-contained' }
type CalendarDefaults = { variant?: 'standard' | 'expressive' }
type EditorDefaults = { variant?: 'standard' | 'expressive' | 'expressive-contained' }

/** Defaults by component name. Only the props listed here can be set app-wide. */
/** How amounts are written (MPrice, and so every commerce component, which draws its prices with it) */
export interface MoneyDefaults {
  /** ISO 4217 code (`USD`, `ARS`, `EUR`…); `''` for a plain number */
  currency?: string
  /** `auto`: the dollar-sign currencies say their country (AR$, MX$); else Intl's `currencyDisplay` (`narrowSymbol`: a plain $ for any dollar or peso) */
  currencyDisplay?: 'auto' | 'symbol' | 'narrowSymbol' | 'code' | 'name'
  /** Drop the decimals of whole amounts */
  trimZeros?: boolean
}

export interface M3ComponentDefaults {
  MButton?: { morph?: boolean }
  MIconButton?: { morph?: boolean; vibrant?: boolean }
  MMenu?: MenuDefaults
  MContextMenu?: MenuDefaults
  MTextField?: TonalDefaults
  MNumberField?: TonalDefaults & { localized?: boolean }
  MMaskField?: TonalDefaults
  MDurationField?: TonalDefaults
  MPhoneInput?: TonalDefaults
  MPinInput?: TonalDefaults
  MTagInput?: TonalDefaults
  MDatePicker?: TonalDefaults & DateDefaults
  MDateRangePicker?: TonalDefaults & DateDefaults
  MDatePickerModal?: DateDefaults
  MDatePickerInline?: DateDefaults
  MTimePicker?: TonalDefaults & VibrantDefaults
  MColorPicker?: TonalDefaults
  MSelect?: SelectDefaults
  MMultiSelect?: SelectDefaults
  MAutocomplete?: SelectDefaults
  MMultiAutocomplete?: SelectDefaults
  MCascader?: SelectDefaults
  MTreeSelect?: SelectDefaults
  MFormRenderer?: TonalDefaults
  MPropertyGrid?: TonalDefaults
  MTimePickerModal?: VibrantDefaults
  MTimePickerInline?: VibrantDefaults
  MTimeScroll?: VibrantDefaults
  MFloorPlanInspector?: TonalDefaults
  MTable?: TableDefaults
  MDataTable?: TableDefaults
  MVirtualTable?: TableDefaults
  MTreeTable?: TableDefaults
  MPrice?: MoneyDefaults
  MBadge?: { max?: number }
  MCalendar?: CalendarDefaults
  MScheduler?: CalendarDefaults
  MCodeEditor?: EditorDefaults
  MJsonEditor?: EditorDefaults
  MDiffViewer?: EditorDefaults
  MJsonViewer?: EditorDefaults
  MTerminal?: EditorDefaults
  MLogViewer?: EditorDefaults
  MRichTextEditor?: EditorDefaults
  MSpreadsheet?: EditorDefaults
  MMarkdown?: EditorDefaults
  MFlowNode?: { expressive?: boolean }
  MFlowHandle?: { expressive?: boolean }
  MExpansionPanel?: { variant?: 'outlined' | 'filled' | 'elevated' | 'expressive' }
}

/** Defaults shared by a group of components; a component's own entry wins over its group's. */
export interface M3GroupDefaults {
  /**
   * Every field-shaped component: text/number/mask/phone/pin/tag fields, the selects and autocompletes, the date,
   * time and color pickers, and composites that draw fields (`MFormRenderer`, `MPropertyGrid` and so
   * `MFloorPlanInspector`, the table filters, `MAddressField`…, whose inner fields pick the group up themselves).
   */
  fields?: TonalDefaults
}

export interface M3Defaults extends M3ComponentDefaults, M3GroupDefaults {}

export type M3DefaultsComponent = keyof M3ComponentDefaults

/** Which components each group reaches. */
export const DEFAULT_GROUPS: Record<keyof M3GroupDefaults, readonly M3DefaultsComponent[]> = {
  fields: [
    'MTextField', 'MNumberField', 'MMaskField', 'MDurationField', 'MPhoneInput', 'MPinInput', 'MTagInput',
    'MDatePicker', 'MDateRangePicker', 'MTimePicker', 'MColorPicker',
    'MSelect', 'MMultiSelect', 'MAutocomplete', 'MMultiAutocomplete', 'MCascader', 'MTreeSelect',
    'MFormRenderer', 'MPropertyGrid', 'MFloorPlanInspector',
  ],
}

/**
 * What `expressive: true` turns on (by component or group, same precedence). Props whose default is already the
 * expressive one (`expressiveMenu`, `MFabMenu`'s motion) aren't listed; the app-wide motion and color schemes are
 * switched by the plugin itself.
 */
export const EXPRESSIVE_DEFAULTS: M3Defaults = {
  fields: { tonal: true },
  MButton: { morph: true },
  MIconButton: { morph: true },
  MMenu: { variant: 'expressive' },
  MContextMenu: { variant: 'expressive' },
  MTimePicker: { vibrant: true },
  MTimePickerModal: { vibrant: true },
  MTimePickerInline: { vibrant: true },
  MTimeScroll: { vibrant: true },
  MTable: { variant: 'expressive' },
  MDataTable: { variant: 'expressive' },
  MVirtualTable: { variant: 'expressive' },
  MTreeTable: { variant: 'expressive' },
  MCalendar: { variant: 'expressive' },
  MScheduler: { variant: 'expressive' },
  MCodeEditor: { variant: 'expressive' },
  MJsonEditor: { variant: 'expressive' },
  MDiffViewer: { variant: 'expressive' },
  MJsonViewer: { variant: 'expressive' },
  MTerminal: { variant: 'expressive' },
  MLogViewer: { variant: 'expressive' },
  MRichTextEditor: { variant: 'expressive' },
  MSpreadsheet: { variant: 'expressive' },
  MMarkdown: { variant: 'expressive' },
  MExpansionPanel: { variant: 'expressive' },
  MFlowNode: { expressive: true },
  MFlowHandle: { expressive: true },
}

export interface M3DefaultsContext {
  defaults?: MaybeRef<M3Defaults | undefined>
  expressive?: MaybeRef<boolean | undefined>
}

export const M3_DEFAULTS_KEY: InjectionKey<M3DefaultsContext> = Symbol('m3-defaults')

const groupsOf = (component: M3DefaultsComponent) =>
  (Object.keys(DEFAULT_GROUPS) as (keyof M3GroupDefaults)[]).filter((g) => DEFAULT_GROUPS[g].includes(component))

function lookup(table: M3Defaults | undefined, component: M3DefaultsComponent, prop: string): unknown {
  if (!table) return undefined
  const own = (table[component] as Record<string, unknown> | undefined)?.[prop]
  if (own !== undefined) return own
  for (const g of groupsOf(component)) {
    const v = (table[g] as Record<string, unknown> | undefined)?.[prop]
    if (v !== undefined) return v
  }
  return undefined
}

/** The value for `component`'s `prop` when the consumer didn't pass it. Pure: no plugin context needed. */
export function resolveDefault<T>(ctx: M3DefaultsContext | null | undefined, component: M3DefaultsComponent, prop: string, fallback: T): T {
  if (!ctx) return fallback
  const fromDefaults = lookup(toValue(ctx.defaults), component, prop)
  if (fromDefaults !== undefined) return fromDefaults as T
  if (toValue(ctx.expressive)) {
    const fromExpressive = lookup(EXPRESSIVE_DEFAULTS, component, prop)
    if (fromExpressive !== undefined) return fromExpressive as T
  }
  return fallback
}

const hyphenate = (s: string) => s.replace(/\B([A-Z])/g, '-$1').toLowerCase()

function passed(instance: ComponentInternalInstance, prop: string): boolean {
  const raw = instance.vnode.props
  if (!raw) return false
  return raw[prop] !== undefined || raw[hyphenate(prop)] !== undefined
}

/**
 * For a `withDefaults` factory: `morph: () => globalDefault('MButton', 'morph', false)`. Vue only calls it when the
 * prop wasn't passed, with the component as current instance, so `inject` reaches the app's `createM3UI` options.
 * Vue caches a factory's result per instance; when `defaults` or `expressive` is a ref, a watcher (in the
 * component's scope, so it stops on unmount; none on the server) writes the new value into that cache and, while the
 * prop is still unpassed, into the props.
 */
export function globalDefault<C extends M3DefaultsComponent, P extends keyof NonNullable<M3ComponentDefaults[C]> & string>(
  component: C,
  prop: P,
  fallback: NonNullable<NonNullable<M3ComponentDefaults[C]>[P]>,
): NonNullable<NonNullable<M3ComponentDefaults[C]>[P]> {
  const instance = getCurrentInstance()
  if (!instance) return fallback
  const ctx = inject(M3_DEFAULTS_KEY, null)
  const value = resolveDefault(ctx, component, prop, fallback)
  if (ctx && (isRef(ctx.defaults) || isRef(ctx.expressive))) {
    watch(
      () => resolveDefault(ctx, component, prop, fallback),
      (next) => {
        const internal = instance as ComponentInternalInstance & { propsDefaults?: Record<string, unknown> }
        if (internal.propsDefaults) internal.propsDefaults[prop] = next
        if (!passed(instance, prop)) (instance.props as Record<string, unknown>)[prop] = next
      },
    )
  }
  return value
}
