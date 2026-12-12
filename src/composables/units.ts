// Unit conversion for the /math entry: lengths, masses, volumes, temperatures, times, speeds, areas and data sizes,
// converted through one base unit per category, formatted with Intl.NumberFormat's units where Intl has them
// (`5 km`, `5 kilómetros`) and the symbol where it doesn't (`5 m²`). Pure functions, no dependency.

export type UnitCategory = 'length' | 'mass' | 'volume' | 'temperature' | 'time' | 'speed' | 'area' | 'data'

/** A unit: how many base units one of it is (`factor`), plus an `offset` for temperatures */
export interface UnitDef {
  /** Its id, which is also its usual symbol in ASCII (`km`, `m2`, `degF`) */
  id: string
  category: UnitCategory
  /** Symbol shown when Intl has no name for it (`m²`, `°F`) */
  symbol: string
  /** Base units in one of it (base: m, kg, L, K, s, m/s, m², byte) */
  factor: number
  /** Base units added after scaling (temperatures only) */
  offset?: number
  /** Intl.NumberFormat's unit identifier, when Intl knows it */
  intl?: string
  /** Which system it belongs to, for `bestUnit` */
  system?: 'metric' | 'imperial' | 'binary'
  /** Other spellings `parseQuantity` and the converters accept */
  aliases?: string[]
}

const u = (id: string, category: UnitCategory, factor: number, symbol: string, rest: Partial<UnitDef> = {}): UnitDef =>
  ({ id, category, factor, symbol, ...rest })

const US_GALLON = 0.003785411784 // m³
const DAY = 86400

/** Every unit, by id */
export const units: Record<string, UnitDef> = Object.fromEntries([
  // Length (base: meter)
  u('mm', 'length', 0.001, 'mm', { intl: 'millimeter', system: 'metric', aliases: ['millimeter', 'millimetre', 'millimeters', 'millimetres'] }),
  u('cm', 'length', 0.01, 'cm', { intl: 'centimeter', system: 'metric', aliases: ['centimeter', 'centimetre', 'centimeters', 'centimetres'] }),
  u('m', 'length', 1, 'm', { intl: 'meter', system: 'metric', aliases: ['meter', 'metre', 'meters', 'metres'] }),
  u('km', 'length', 1000, 'km', { intl: 'kilometer', system: 'metric', aliases: ['kilometer', 'kilometre', 'kilometers', 'kilometres'] }),
  u('in', 'length', 0.0254, 'in', { intl: 'inch', system: 'imperial', aliases: ['inch', 'inches', '"', '″'] }),
  u('ft', 'length', 0.3048, 'ft', { intl: 'foot', system: 'imperial', aliases: ['foot', 'feet', "'", '′'] }),
  u('yd', 'length', 0.9144, 'yd', { intl: 'yard', system: 'imperial', aliases: ['yard', 'yards'] }),
  u('mi', 'length', 1609.344, 'mi', { intl: 'mile', system: 'imperial', aliases: ['mile', 'miles'] }),
  u('nmi', 'length', 1852, 'nmi', { aliases: ['nautical mile', 'nautical miles', 'NM'] }),
  // Mass (base: kilogram)
  u('mg', 'mass', 1e-6, 'mg', { system: 'metric', aliases: ['milligram', 'milligrams'] }),
  u('g', 'mass', 0.001, 'g', { intl: 'gram', system: 'metric', aliases: ['gram', 'grams', 'gramme'] }),
  u('kg', 'mass', 1, 'kg', { intl: 'kilogram', system: 'metric', aliases: ['kilogram', 'kilograms', 'kilo', 'kilos'] }),
  u('t', 'mass', 1000, 't', { system: 'metric', aliases: ['tonne', 'tonnes', 'metric ton'] }),
  u('oz', 'mass', 0.028349523125, 'oz', { intl: 'ounce', system: 'imperial', aliases: ['ounce', 'ounces'] }),
  u('lb', 'mass', 0.45359237, 'lb', { intl: 'pound', system: 'imperial', aliases: ['pound', 'pounds', 'lbs'] }),
  u('st', 'mass', 6.35029318, 'st', { intl: 'stone', aliases: ['stone', 'stones'] }),
  // Volume (base: liter; US customary measures)
  u('ml', 'volume', 0.001, 'mL', { intl: 'milliliter', system: 'metric', aliases: ['mL', 'milliliter', 'millilitre', 'milliliters', 'millilitres', 'cm3', 'cc'] }),
  u('l', 'volume', 1, 'L', { intl: 'liter', system: 'metric', aliases: ['L', 'liter', 'litre', 'liters', 'litres'] }),
  u('m3', 'volume', 1000, 'm³', { system: 'metric', aliases: ['m³', 'cubic meter', 'cubic meters', 'cubic metre'] }),
  u('tsp', 'volume', US_GALLON * 1000 / 768, 'tsp', { aliases: ['teaspoon', 'teaspoons'] }),
  u('tbsp', 'volume', US_GALLON * 1000 / 256, 'tbsp', { aliases: ['tablespoon', 'tablespoons'] }),
  u('floz', 'volume', US_GALLON * 1000 / 128, 'fl oz', { intl: 'fluid-ounce', system: 'imperial', aliases: ['fl oz', 'fluid ounce', 'fluid ounces'] }),
  u('cup', 'volume', US_GALLON * 1000 / 16, 'cup', { system: 'imperial', aliases: ['cups'] }),
  u('pt', 'volume', US_GALLON * 1000 / 8, 'pt', { aliases: ['pint', 'pints'] }),
  u('qt', 'volume', US_GALLON * 1000 / 4, 'qt', { aliases: ['quart', 'quarts'] }),
  u('gal', 'volume', US_GALLON * 1000, 'gal', { intl: 'gallon', system: 'imperial', aliases: ['gallon', 'gallons'] }),
  // Temperature (base: kelvin)
  u('degC', 'temperature', 1, '°C', { offset: 273.15, intl: 'celsius', aliases: ['°C', 'C', 'celsius', 'ºC'] }),
  u('degF', 'temperature', 5 / 9, '°F', { offset: 459.67 * 5 / 9, intl: 'fahrenheit', aliases: ['°F', 'F', 'fahrenheit', 'ºF'] }),
  u('K', 'temperature', 1, 'K', { aliases: ['kelvin', 'kelvins'] }),
  // Time (base: second)
  u('ns', 'time', 1e-9, 'ns', { intl: 'nanosecond', aliases: ['nanosecond', 'nanoseconds'] }),
  u('us', 'time', 1e-6, 'µs', { intl: 'microsecond', aliases: ['µs', 'μs', 'microsecond', 'microseconds'] }),
  u('ms', 'time', 0.001, 'ms', { intl: 'millisecond', aliases: ['millisecond', 'milliseconds'] }),
  u('s', 'time', 1, 's', { intl: 'second', aliases: ['sec', 'second', 'seconds'] }),
  u('min', 'time', 60, 'min', { intl: 'minute', aliases: ['minute', 'minutes'] }),
  u('h', 'time', 3600, 'h', { intl: 'hour', aliases: ['hr', 'hour', 'hours'] }),
  u('d', 'time', DAY, 'd', { intl: 'day', aliases: ['day', 'days'] }),
  u('wk', 'time', 7 * DAY, 'wk', { intl: 'week', aliases: ['week', 'weeks'] }),
  u('mo', 'time', 365.2425 / 12 * DAY, 'mo', { intl: 'month', aliases: ['month', 'months'] }),
  u('yr', 'time', 365.2425 * DAY, 'yr', { intl: 'year', aliases: ['y', 'year', 'years'] }),
  // Speed (base: meter per second)
  u('m/s', 'speed', 1, 'm/s', { intl: 'meter-per-second', system: 'metric', aliases: ['mps'] }),
  u('km/h', 'speed', 1000 / 3600, 'km/h', { intl: 'kilometer-per-hour', system: 'metric', aliases: ['kmh', 'kph'] }),
  u('mph', 'speed', 1609.344 / 3600, 'mph', { intl: 'mile-per-hour', system: 'imperial', aliases: ['mi/h'] }),
  u('ft/s', 'speed', 0.3048, 'ft/s', { intl: 'foot-per-second', system: 'imperial', aliases: ['fps'] }),
  u('kn', 'speed', 1852 / 3600, 'kn', { aliases: ['knot', 'knots', 'kt'] }),
  // Area (base: square meter)
  u('mm2', 'area', 1e-6, 'mm²', { system: 'metric', aliases: ['mm²'] }),
  u('cm2', 'area', 1e-4, 'cm²', { system: 'metric', aliases: ['cm²'] }),
  u('m2', 'area', 1, 'm²', { system: 'metric', aliases: ['m²', 'square meter', 'square meters', 'square metre'] }),
  u('ha', 'area', 1e4, 'ha', { intl: 'hectare', system: 'metric', aliases: ['hectare', 'hectares'] }),
  u('km2', 'area', 1e6, 'km²', { system: 'metric', aliases: ['km²'] }),
  u('in2', 'area', 0.0254 ** 2, 'in²', { system: 'imperial', aliases: ['in²', 'square inch', 'square inches'] }),
  u('ft2', 'area', 0.3048 ** 2, 'ft²', { system: 'imperial', aliases: ['ft²', 'sq ft', 'square foot', 'square feet'] }),
  u('yd2', 'area', 0.9144 ** 2, 'yd²', { aliases: ['yd²'] }),
  u('ac', 'area', 4046.8564224, 'ac', { intl: 'acre', system: 'imperial', aliases: ['acre', 'acres'] }),
  u('mi2', 'area', 1609.344 ** 2, 'mi²', { system: 'imperial', aliases: ['mi²', 'square mile', 'square miles'] }),
  // Data (base: byte; kB = 1000 B, KiB = 1024 B)
  u('bit', 'data', 1 / 8, 'bit', { intl: 'bit', aliases: ['bits', 'b'] }),
  u('kbit', 'data', 1000 / 8, 'kbit', { intl: 'kilobit', aliases: ['kb', 'kilobit', 'kilobits'] }),
  u('Mbit', 'data', 1e6 / 8, 'Mbit', { intl: 'megabit', aliases: ['Mb', 'megabit', 'megabits'] }),
  u('Gbit', 'data', 1e9 / 8, 'Gbit', { intl: 'gigabit', aliases: ['Gb', 'gigabit', 'gigabits'] }),
  u('B', 'data', 1, 'B', { intl: 'byte', system: 'metric', aliases: ['byte', 'bytes'] }),
  u('kB', 'data', 1e3, 'kB', { intl: 'kilobyte', system: 'metric', aliases: ['KB', 'kilobyte', 'kilobytes'] }),
  u('MB', 'data', 1e6, 'MB', { intl: 'megabyte', system: 'metric', aliases: ['megabyte', 'megabytes'] }),
  u('GB', 'data', 1e9, 'GB', { intl: 'gigabyte', system: 'metric', aliases: ['gigabyte', 'gigabytes'] }),
  u('TB', 'data', 1e12, 'TB', { intl: 'terabyte', system: 'metric', aliases: ['terabyte', 'terabytes'] }),
  u('PB', 'data', 1e15, 'PB', { intl: 'petabyte', system: 'metric', aliases: ['petabyte', 'petabytes'] }),
  u('KiB', 'data', 1024, 'KiB', { system: 'binary', aliases: ['kibibyte', 'kibibytes'] }),
  u('MiB', 'data', 1024 ** 2, 'MiB', { system: 'binary', aliases: ['mebibyte', 'mebibytes'] }),
  u('GiB', 'data', 1024 ** 3, 'GiB', { system: 'binary', aliases: ['gibibyte', 'gibibytes'] }),
  u('TiB', 'data', 1024 ** 4, 'TiB', { system: 'binary', aliases: ['tebibyte', 'tebibytes'] }),
].map((d) => [d.id, d]))

/** The categories, in the order a picker would list them */
export const unitCategories: UnitCategory[] = ['length', 'mass', 'volume', 'temperature', 'time', 'speed', 'area', 'data']

// Exact ids first, then aliases (case sensitive: `mB` isn't `MB`), then aliases ignoring case
const byAlias = new Map<string, UnitDef>()
const byAliasLower = new Map<string, UnitDef>()
for (const d of Object.values(units)) {
  for (const a of [d.id, d.symbol, ...(d.aliases ?? [])]) {
    if (!byAlias.has(a)) byAlias.set(a, d)
    const low = a.toLowerCase()
    if (!byAliasLower.has(low)) byAliasLower.set(low, d)
  }
}

/** A unit by id, symbol or alias (`'km'`, `'kilometres'`, `'°F'`); undefined when there's none */
export function findUnit(name: string): UnitDef | undefined {
  const n = name.trim()
  return units[n] ?? byAlias.get(n) ?? byAliasLower.get(n.toLowerCase())
}

function need(name: string | UnitDef): UnitDef {
  if (typeof name !== 'string') return name
  const d = findUnit(name)
  if (!d) throw new Error(`Unknown unit "${name}"`)
  return d
}

/** The units of a category, in the order of the table */
export function unitsOf(category: UnitCategory): UnitDef[] {
  return Object.values(units).filter((d) => d.category === category)
}

/**
 * Converts a value between two units of the same category: `convertUnit(5, 'km', 'mi')`. Throws for an unknown unit
 * or two categories (`kg` to `m`)
 */
export function convertUnit(value: number, from: string | UnitDef, to: string | UnitDef): number {
  const a = need(from), b = need(to)
  if (a.category !== b.category) throw new Error(`Can't convert ${a.category} (${a.id}) to ${b.category} (${b.id})`)
  if (a === b) return value
  const base = value * a.factor + (a.offset ?? 0)
  const out = (base - (b.offset ?? 0)) / b.factor
  // Floating point noise (0.30000000000000004) out of exact conversions
  return Math.abs(out) < 1e15 ? +out.toPrecision(15) : out
}

/** The value in every other unit of its category */
export function convertAll(value: number, from: string | UnitDef): { unit: UnitDef; value: number }[] {
  const a = need(from)
  return unitsOf(a.category).filter((d) => d !== a).map((d) => ({ unit: d, value: convertUnit(value, a, d) }))
}

const LADDERS: Partial<Record<UnitCategory, Partial<Record<'metric' | 'imperial' | 'binary' | 'bits' | 'any', string[]>>>> = {
  length: { metric: ['mm', 'cm', 'm', 'km'], imperial: ['in', 'ft', 'mi'] },
  mass: { metric: ['mg', 'g', 'kg', 't'], imperial: ['oz', 'lb'] },
  volume: { metric: ['ml', 'l', 'm3'], imperial: ['floz', 'cup', 'gal'] },
  time: { any: ['ns', 'us', 'ms', 's', 'min', 'h', 'd', 'yr'] },
  area: { metric: ['mm2', 'cm2', 'm2', 'ha', 'km2'], imperial: ['in2', 'ft2', 'ac', 'mi2'] },
  data: { metric: ['B', 'kB', 'MB', 'GB', 'TB', 'PB'], binary: ['B', 'KiB', 'MiB', 'GiB', 'TiB'], bits: ['bit', 'kbit', 'Mbit', 'Gbit'] },
}

/**
 * The unit that reads best for a value: the largest of its system's ladder in which it's at least 1
 * (`bestUnit(1500, 'm')` → 1.5 km, `bestUnit(0.02, 'm')` → 2 cm, `bestUnit(5e6, 'B')` → 5 MB). Temperatures and
 * speeds stay as they are. `system` switches ladders (`bestUnit(5000, 'm', { system: 'imperial' })` → 3.11 mi)
 */
export function bestUnit(
  value: number,
  from: string | UnitDef,
  options: { system?: 'metric' | 'imperial' | 'binary'; candidates?: string[] } = {},
): { value: number; unit: UnitDef } {
  const a = need(from)
  const ladders = LADDERS[a.category]
  let ladder = options.candidates
  if (!ladder && ladders) {
    const sys = options.system ?? (a.category === 'data' && a.id.includes('bit') ? 'bits' : a.system ?? 'metric')
    ladder = ladders[sys as keyof typeof ladders] ?? ladders.any ?? ladders.metric
  }
  if (!ladder || !Number.isFinite(value) || value === 0) return { value, unit: a }
  const steps = ladder.map(need)
  let pick = steps[0]!
  for (const d of steps) if (Math.abs(convertUnit(value, a, d)) >= 1 - 1e-9) pick = d
  return { value: convertUnit(value, a, pick), unit: pick }
}

export interface UnitFormatOptions {
  /** BCP-47 language (defaults to the runtime's) */
  locale?: string
  /** `short` (5 km), `long` (5 kilometers) or `narrow` (5km); units Intl doesn't know always show their symbol */
  unitDisplay?: 'short' | 'long' | 'narrow'
  maximumFractionDigits?: number
  minimumFractionDigits?: number
  maximumSignificantDigits?: number
  /** Intl notation: `compact` for 1.2K, `scientific`, … */
  notation?: Intl.NumberFormatOptions['notation']
}

const intlSupport = new Map<string, boolean>()
function intlKnows(unit: string): boolean {
  let ok = intlSupport.get(unit)
  if (ok === undefined) {
    try {
      new Intl.NumberFormat('en', { style: 'unit', unit })
      ok = true
    } catch {
      ok = false
    }
    intlSupport.set(unit, ok)
  }
  return ok
}

function digits(value: number, o: UnitFormatOptions): Intl.NumberFormatOptions {
  if (o.maximumFractionDigits != null || o.minimumFractionDigits != null || o.maximumSignificantDigits != null) {
    return { maximumFractionDigits: o.maximumFractionDigits, minimumFractionDigits: o.minimumFractionDigits, maximumSignificantDigits: o.maximumSignificantDigits }
  }
  // Two decimals for everyday values, three significant digits for small ones (0.000123 km isn't 0 km)
  return Math.abs(value) >= 1 || value === 0 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 3 }
}

/** A number in the language's format, without a unit, with the same digit rules as `formatUnit` */
export function formatNumber(value: number, options: UnitFormatOptions = {}): string {
  return new Intl.NumberFormat(options.locale, { ...digits(value, options), notation: options.notation }).format(value)
}

/**
 * A value with its unit, in the language's format: `formatUnit(5.5, 'km', { locale: 'es', unitDisplay: 'long' })` →
 * "5,5 kilómetros". Units Intl has no name for show their symbol after the number (`12 m²`)
 */
export function formatUnit(value: number, unit: string | UnitDef, options: UnitFormatOptions = {}): string {
  const d = need(unit)
  const base: Intl.NumberFormatOptions = { ...digits(value, options), notation: options.notation }
  if (d.intl && intlKnows(d.intl)) {
    return new Intl.NumberFormat(options.locale, { ...base, style: 'unit', unit: d.intl, unitDisplay: options.unitDisplay ?? 'short' }).format(value)
  }
  const n = new Intl.NumberFormat(options.locale, base).format(value)
  return d.category === 'temperature' || options.unitDisplay === 'narrow' ? `${n}${d.id === 'K' ? ' ' : ''}${d.symbol}` : `${n} ${d.symbol}`
}

/**
 * Reads a quantity people type: `"5 km"`, `"3.2kg"`, `"72 °F"`, `"1,5 l"` (a lone comma is a decimal comma), `"-4 C"`.
 * Null when there's no number or no unit it knows
 */
export function parseQuantity(text: string): { value: number; unit: UnitDef } | null {
  const m = /^\s*([-+−]?(?:\d[\d\s,.']*\d|\d)(?:[eE][+-]?\d+)?)\s*(.+?)\s*$/.exec(text)
  if (!m) return null
  let num = m[1]!.replace('−', '-').replace(/[\s']/g, '')
  const commas = (num.match(/,/g) ?? []).length
  const dots = (num.match(/\./g) ?? []).length
  if (commas && dots) num = num.lastIndexOf(',') > num.lastIndexOf('.') ? num.replace(/\./g, '').replace(',', '.') : num.replace(/,/g, '')
  else if (commas === 1 && !/,\d{3}$/.test(num)) num = num.replace(',', '.')
  else num = num.replace(/,/g, '')
  const value = Number(num)
  const unit = findUnit(m[2]!)
  return Number.isFinite(value) && unit ? { value, unit } : null
}
