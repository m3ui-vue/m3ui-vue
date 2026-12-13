// The chemical elements for MPeriodicTable and anything else that needs them: where each sits in the table
// (computed from the atomic number, so it needs no data), and the data itself, loaded on demand (PubChem's table,
// ~5 KB gzipped) with names in the app's language (Wikidata, one small chunk per language). Exported from
// `/science`.

export type ElementCategory =
  | 'alkali-metal'
  | 'alkaline-earth-metal'
  | 'transition-metal'
  | 'post-transition-metal'
  | 'metalloid'
  | 'nonmetal'
  | 'halogen'
  | 'noble-gas'
  | 'lanthanide'
  | 'actinide'

export const ELEMENT_CATEGORIES: ElementCategory[] = [
  'alkali-metal',
  'alkaline-earth-metal',
  'transition-metal',
  'post-transition-metal',
  'metalloid',
  'nonmetal',
  'halogen',
  'noble-gas',
  'lanthanide',
  'actinide',
]

/** The numeric properties a table can be colored by */
export type ElementProperty =
  | 'mass'
  | 'electronegativity'
  | 'radius'
  | 'ionization'
  | 'affinity'
  | 'melting'
  | 'boiling'
  | 'density'
  | 'year'

export const ELEMENT_PROPERTIES: ElementProperty[] = ['mass', 'electronegativity', 'radius', 'ionization', 'affinity', 'melting', 'boiling', 'density', 'year']

/** Units of each property, as written after the value */
export const ELEMENT_UNITS: Record<ElementProperty, string> = {
  mass: 'u',
  electronegativity: '',
  radius: 'pm',
  ionization: 'eV',
  affinity: 'eV',
  melting: 'K',
  boiling: 'K',
  density: 'g/cm³',
  year: '',
}

export interface ChemicalElement {
  /** Atomic number */
  z: number
  symbol: string
  /** English name (MPeriodicTable shows the app language's) */
  name: string
  /** Standard atomic weight, u (the most stable isotope's mass for synthetic elements) */
  mass: number | null
  category: ElementCategory
  /** Electron configuration, noble-gas shorthand (`[Ne]3s1`) */
  configuration: string
  /** Pauling electronegativity */
  electronegativity: number | null
  /** Atomic radius, pm */
  radius: number | null
  /** First ionization energy, eV */
  ionization: number | null
  /** Electron affinity, eV */
  affinity: number | null
  /** Common oxidation states, e.g. `+1, -1` */
  oxidationStates: string
  /** At standard conditions; null when unknown (the superheavy ones) */
  state: 'solid' | 'liquid' | 'gas' | null
  /** Melting point, K */
  melting: number | null
  /** Boiling point, K */
  boiling: number | null
  /** Density, g/cm³ */
  density: number | null
  /** Year of discovery; 0 for elements known since antiquity */
  year: number | null
  /** IUPAC group 1–18 (null for the lanthanides and actinides, which sit in the f-block rows) */
  group: number | null
  /** Period 1–7 */
  period: number
  block: 's' | 'p' | 'd' | 'f'
}

/** The compact form the generated data uses */
export type ElementTuple = [
  number, string, string, number | null, ElementCategory, string,
  number | null, number | null, number | null, number | null,
  string, string, number | null, number | null, number | null, number | null,
]

const PERIOD_ENDS = [2, 10, 18, 36, 54, 86, 118]

/**
 * Where an element sits: its period, group (null in the f-block), block, and its cell in the usual 18-column layout
 * with the f-block in two rows below (`row` 9 and 10 are the lanthanides and actinides, `col` 3–17 for them).
 */
export function elementPosition(z: number): { period: number; group: number | null; block: 's' | 'p' | 'd' | 'f'; row: number; col: number } {
  const period = PERIOD_ENDS.findIndex((end) => z <= end) + 1
  const n = z - (PERIOD_ENDS[period - 2] ?? 0) // place within its period, from 1
  if (period === 1) return z === 1 ? { period, group: 1, block: 's', row: 1, col: 1 } : { period, group: 18, block: 's', row: 1, col: 18 }
  if (period <= 3) {
    const group = n <= 2 ? n : n + 10
    return { period, group, block: n <= 2 ? 's' : 'p', row: period, col: group }
  }
  if (period <= 5) {
    const block = n <= 2 ? 's' : n <= 12 ? 'd' : 'p'
    return { period, group: n, block, row: period, col: n }
  }
  if (n <= 2) return { period, group: n, block: 's', row: period, col: n }
  if (n <= 17) return { period, group: null, block: 'f', row: period + 3, col: n }
  const group = n - 14
  return { period, group, block: group <= 12 ? 'd' : 'p', row: period, col: group }
}

/** An element from its tuple */
export function elementFromTuple(t: ElementTuple): ChemicalElement {
  const pos = elementPosition(t[0])
  const state = t[11] === 's' ? 'solid' : t[11] === 'l' ? 'liquid' : t[11] === 'g' ? 'gas' : null
  return {
    z: t[0], symbol: t[1], name: t[2], mass: t[3], category: t[4], configuration: t[5],
    electronegativity: t[6], radius: t[7], ionization: t[8], affinity: t[9], oxidationStates: t[10], state,
    melting: t[12], boiling: t[13], density: t[14], year: t[15],
    group: pos.group, period: pos.period, block: pos.block,
  }
}

let cache: Promise<ChemicalElement[]> | null = null
/** All 118 elements, by atomic number (loaded once, on first call) */
export function loadElements(): Promise<ChemicalElement[]> {
  cache ??= import('../data/elements').then((m) => m.default.map(elementFromTuple))
  return cache
}

const NAME_LOADERS: Record<string, () => Promise<{ default: string[] }>> = {
  es: () => import('../data/element-names/element-names-es'),
  fr: () => import('../data/element-names/element-names-fr'),
  pt: () => import('../data/element-names/element-names-pt'),
  de: () => import('../data/element-names/element-names-de'),
  ja: () => import('../data/element-names/element-names-ja'),
  zh: () => import('../data/element-names/element-names-zh'),
  ko: () => import('../data/element-names/element-names-ko'),
  ar: () => import('../data/element-names/element-names-ar'),
  pl: () => import('../data/element-names/element-names-pl'),
}
const nameCache = new Map<string, Promise<string[] | null>>()

/**
 * The element names in a language (`es`, `pt-BR`… by its first two letters), indexed by atomic number − 1; null
 * for English or a language without names (use each element's `name`).
 */
export function loadElementNames(lang: string): Promise<string[] | null> {
  const code = (lang || 'en').slice(0, 2).toLowerCase()
  const loader = NAME_LOADERS[code]
  if (!loader) return Promise.resolve(null)
  let p = nameCache.get(code)
  if (!p) { p = loader().then((m) => m.default); nameCache.set(code, p) }
  return p
}

/** A numeric property of an element (null when unknown) */
export function elementValue(e: ChemicalElement, p: ElementProperty): number | null {
  return e[p]
}
