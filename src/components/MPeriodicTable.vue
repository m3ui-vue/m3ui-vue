<script setup lang="ts">
/**
 * The periodic table: all 118 elements in the 18-column layout with the lanthanides and actinides in their own two
 * rows, colored by category or as a heat map of a numeric property (mass, electronegativity, radius, ionization
 * energy, electron affinity, melting / boiling point, density, year of discovery) on an M3 tonal ramp. Selecting an
 * element shows it large in the gap above the transition metals and, below the table, a card with everything known
 * about it. Search by name (in the app's language), symbol or number; the legend's categories filter. Arrow keys
 * move through the cells, Home / End along a row. The table scrolls sideways when its box is narrower than it.
 *
 * Data is loaded on demand (PubChem's table, about 5 KB gzipped, and the element names for the app's language from
 * Wikidata): nothing ships with the component. From the `/science` entry point. Not an M3 spec component.
 *
 * @slot detail Replaces the card below the table: `{ element, name }` (element is null until one is selected)
 * @slot cell Replaces a cell's content: `{ element, name, selected }`
 * @event update:modelValue The selected element's atomic number, or null (v-model)
 * @event update:colorBy What the cells are colored by (v-model:colorBy)
 * @event update:query The search text (v-model:query)
 * @event select The element picked, with its data
 */
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import MSearchField from './MSearchField.vue'
import MSelect from './MSelect.vue'
import MChip from './MChip.vue'
import { useLocale } from '../composables/useLocale'
import {
  ELEMENT_CATEGORIES,
  ELEMENT_PROPERTIES,
  ELEMENT_UNITS,
  elementPosition,
  loadElementNames,
  loadElements,
  type ChemicalElement,
  type ElementCategory,
  type ElementProperty,
} from '../composables/elements'

const props = withDefaults(
  defineProps<{
    /** The selected element's atomic number (v-model) */
    modelValue?: number | null
    /** Color by category, or a heat map of a property (v-model:colorBy) */
    colorBy?: 'category' | ElementProperty
    /** Search text (v-model:query): elements that don't match fade */
    query?: string
    /** Categories to show; the rest fade (the legend's chips toggle them) */
    categories?: ElementCategory[]
    /** Search field and color-by menu above the table */
    toolbar?: boolean
    /** Category chips or the heat map's scale below the table */
    legend?: boolean
    /** The selected element large in the gap above the transition metals */
    inset?: boolean
    /** The card with every property below the table */
    details?: boolean
    /** Narrowest a cell gets before the table scrolls sideways, px */
    cellSize?: number
    /** A heat map's scale: logarithmic for density by default (it spans six orders of magnitude) */
    scale?: 'linear' | 'log' | 'auto'
  }>(),
  {
    modelValue: null,
    colorBy: 'category',
    query: undefined,
    categories: undefined,
    toolbar: true,
    legend: true,
    inset: true,
    details: true,
    cellSize: 44,
    scale: 'auto',
  },
)

const emit = defineEmits<{
  'update:modelValue': [number | null]
  'update:colorBy': ['category' | ElementProperty]
  'update:query': [string]
  'update:categories': [ElementCategory[]]
  select: [ChemicalElement]
}>()

const locale = useLocale()
const grid = ref<HTMLElement | null>(null)

// ─── Data ───
const elements = shallowRef<ChemicalElement[]>([])
const names = shallowRef<string[] | null>(null)
onMounted(async () => { elements.value = await loadElements() })
watch(() => locale.lang, async (lang) => { names.value = await loadElementNames(lang) }, { immediate: true })
const nameOf = (e: ChemicalElement) => names.value?.[e.z - 1] ?? e.name

// ─── State (each v-model also works uncontrolled) ───
const selected = ref<number | null>(props.modelValue)
watch(() => props.modelValue, (v) => { selected.value = v })
const colorMode = ref(props.colorBy)
watch(() => props.colorBy, (v) => { colorMode.value = v })
const search = ref(props.query ?? '')
watch(() => props.query, (v) => { if (v != null) search.value = v })
const shown = ref<ElementCategory[] | null>(props.categories ?? null)
watch(() => props.categories, (v) => { shown.value = v ?? null })

function setColor(v: 'category' | ElementProperty) {
  colorMode.value = v
  emit('update:colorBy', v)
}
function setSearch(v: string) {
  search.value = v
  emit('update:query', v)
}
function toggleCategory(c: ElementCategory) {
  const cur = shown.value ?? []
  const next = cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]
  shown.value = next.length ? next : null
  emit('update:categories', next)
}

const current = computed(() => elements.value.find((e) => e.z === selected.value) ?? null)

function pick(e: ChemicalElement) {
  selected.value = selected.value === e.z ? null : e.z
  emit('update:modelValue', selected.value)
  if (selected.value != null) emit('select', e)
}

// ─── Matching ───
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
function matches(e: ChemicalElement): boolean {
  const q = fold(search.value.trim())
  if (shown.value && !shown.value.includes(e.category)) return false
  if (!q) return true
  if (/^\d+$/.test(q)) return String(e.z) === q
  return fold(e.symbol) === q || fold(nameOf(e)).includes(q) || fold(e.name).includes(q)
}
const filtering = computed(() => !!search.value.trim() || !!shown.value)

// ─── Color ───
const CATEGORY_COLORS: Record<ElementCategory, [string, string]> = {
  'alkali-metal': ['var(--color-error-container)', 'var(--color-on-error-container)'],
  'alkaline-earth-metal': ['var(--color-warning-container)', 'var(--color-on-warning-container)'],
  'transition-metal': ['var(--color-primary-container)', 'var(--color-on-primary-container)'],
  'post-transition-metal': ['var(--color-secondary-container)', 'var(--color-on-secondary-container)'],
  metalloid: ['var(--color-tertiary-container)', 'var(--color-on-tertiary-container)'],
  nonmetal: ['var(--color-success-container)', 'var(--color-on-success-container)'],
  halogen: ['var(--color-info-container)', 'var(--color-on-info-container)'],
  'noble-gas': ['color-mix(in srgb, var(--color-tertiary) 38%, var(--color-surface-container-highest))', 'var(--color-on-surface)'],
  lanthanide: ['color-mix(in srgb, var(--color-primary) 26%, var(--color-surface-container-highest))', 'var(--color-on-surface)'],
  actinide: ['color-mix(in srgb, var(--color-error) 24%, var(--color-surface-container-highest))', 'var(--color-on-surface)'],
}

const prop = computed(() => (colorMode.value === 'category' ? null : colorMode.value))
const useLog = computed(() => prop.value != null && (props.scale === 'log' || (props.scale === 'auto' && prop.value === 'density')))
const range = computed(() => {
  const p = prop.value
  if (!p) return null
  const vals = elements.value.map((e) => e[p]).filter((v): v is number => v != null && (!useLog.value || v > 0) && !(p === 'year' && v === 0))
  if (!vals.length) return null
  return { min: Math.min(...vals), max: Math.max(...vals) }
})
function ramp(e: ChemicalElement): number | null {
  const p = prop.value, r = range.value
  if (!p || !r) return null
  let v = e[p]
  if (v == null) return null
  if (p === 'year' && v === 0) v = r.min // known since antiquity: the oldest end
  if (useLog.value) {
    if (v <= 0) return null
    return r.max === r.min ? 1 : (Math.log(v) - Math.log(r.min)) / (Math.log(r.max) - Math.log(r.min))
  }
  return r.max === r.min ? 1 : (v - r.min) / (r.max - r.min)
}
const rampColor = (t: number) => `color-mix(in srgb, var(--color-primary) ${Math.round(8 + t * 92)}%, var(--color-surface-container-highest))`
function cellStyle(e: ChemicalElement) {
  if (!prop.value) {
    const [bg, fg] = CATEGORY_COLORS[e.category]
    return { backgroundColor: bg, color: fg }
  }
  const t = ramp(e)
  if (t == null) return {}
  return { backgroundColor: rampColor(t), color: t > 0.5 ? 'var(--color-on-primary)' : 'var(--color-on-surface)' }
}

// ─── Formatting ───
const nf = (opts: Intl.NumberFormatOptions = {}) => new Intl.NumberFormat(locale.lang || undefined, opts)
function formatValue(p: ElementProperty, v: number | null): string {
  if (v == null) return locale.periodicNoData
  if (p === 'year') return v === 0 ? locale.periodicAncient : String(v)
  const digits = p === 'density' && v < 0.01 ? { maximumSignificantDigits: 3 } : p === 'mass' ? { maximumFractionDigits: 3 } : { maximumSignificantDigits: 4 }
  const unit = ELEMENT_UNITS[p]
  const text = nf(digits).format(v) + (unit ? ` ${unit}` : '')
  if (p === 'melting' || p === 'boiling') return `${text} (${nf({ maximumFractionDigits: 1 }).format(v - 273.15)} °C)`
  return text
}
const propertyName = (p: ElementProperty) => ({
  mass: locale.periodicMass,
  electronegativity: locale.periodicElectronegativity,
  radius: locale.periodicRadius,
  ionization: locale.periodicIonization,
  affinity: locale.periodicAffinity,
  melting: locale.periodicMelting,
  boiling: locale.periodicBoiling,
  density: locale.periodicDensity,
  year: locale.periodicYear,
})[p]
const categoryName = (c: ElementCategory) => ({
  'alkali-metal': locale.periodicAlkaliMetal,
  'alkaline-earth-metal': locale.periodicAlkalineEarthMetal,
  'transition-metal': locale.periodicTransitionMetal,
  'post-transition-metal': locale.periodicPostTransitionMetal,
  metalloid: locale.periodicMetalloid,
  nonmetal: locale.periodicNonmetal,
  halogen: locale.periodicHalogen,
  'noble-gas': locale.periodicNobleGas,
  lanthanide: locale.periodicLanthanide,
  actinide: locale.periodicActinide,
})[c]
const stateName = (e: ChemicalElement) => (e.state === 'solid' ? locale.periodicSolid : e.state === 'liquid' ? locale.periodicLiquid : e.state === 'gas' ? locale.periodicGas : locale.periodicNoData)
const colorOptions = computed(() => [
  { label: locale.periodicCategory, value: 'category' },
  ...ELEMENT_PROPERTIES.map((p) => ({ label: propertyName(p), value: p })),
])
const massText = (e: ChemicalElement) => (e.mass == null ? '' : nf({ maximumFractionDigits: 3 }).format(e.mass))

// ─── Layout: every cell's place is known from z alone, so the grid renders before the data arrives ───
const cells = computed(() => {
  if (elements.value.length) return elements.value.map((e) => ({ z: e.z, e, ...elementPosition(e.z) }))
  return Array.from({ length: 118 }, (_, i) => ({ z: i + 1, e: null as ChemicalElement | null, ...elementPosition(i + 1) }))
})

// ─── Keyboard: roving focus over the cells ───
const focusZ = ref(1)
watch(selected, (z) => { if (z != null) focusZ.value = z })
function posOf(z: number) { const p = elementPosition(z); return { row: p.row, col: p.col } }
function moveFrom(z: number, dr: number, dc: number): number | null {
  const here = posOf(z)
  const all = cells.value.map((c) => ({ z: c.z, row: c.row, col: c.col }))
  if (dc) {
    const row = all.filter((c) => c.row === here.row && Math.sign(c.col - here.col) === dc)
    if (!row.length) return null
    return row.reduce((a, b) => (Math.abs(b.col - here.col) < Math.abs(a.col - here.col) ? b : a)).z
  }
  // Up / down: the nearest row that way, then the nearest column in it
  const rows = [...new Set(all.filter((c) => Math.sign(c.row - here.row) === dr).map((c) => c.row))].sort((a, b) => dr * (a - b))
  const target = rows[0]
  if (target == null) return null
  const inRow = all.filter((c) => c.row === target)
  return inRow.reduce((a, b) => (Math.abs(b.col - here.col) < Math.abs(a.col - here.col) ? b : a)).z
}
function onCellKey(e: KeyboardEvent, z: number) {
  const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
  let next: number | null = null
  if (moves[e.key]) next = moveFrom(z, ...moves[e.key]!)
  else if (e.key === 'Home' || e.key === 'End') {
    const r = posOf(z).row
    const row = cells.value.filter((c) => c.row === r).sort((a, b) => a.col - b.col)
    next = (e.key === 'Home' ? row[0] : row[row.length - 1])?.z ?? null
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    const el = elements.value.find((x) => x.z === z)
    if (el) pick(el)
    return
  } else if (e.key === 'Escape' && selected.value != null) {
    selected.value = null
    emit('update:modelValue', null)
    return
  } else return
  e.preventDefault()
  if (next == null) return
  focusZ.value = next
  nextTick(() => grid.value?.querySelector<HTMLElement>(`[data-z="${next}"]`)?.focus())
}

const cellAria = (c: { z: number; e: ChemicalElement | null }) => {
  if (!c.e) return String(c.z)
  const parts = [`${nameOf(c.e)}, ${c.e.symbol}`, `${locale.periodicAtomicNumber} ${c.z}`, categoryName(c.e.category)]
  if (prop.value) parts.push(`${propertyName(prop.value)}: ${formatValue(prop.value, c.e[prop.value])}`)
  return parts.join(', ')
}

const detailRows = computed(() => {
  const e = current.value
  if (!e) return []
  return [
    [locale.periodicAtomicNumber, String(e.z)],
    [locale.periodicMass, formatValue('mass', e.mass)],
    [locale.periodicCategory, categoryName(e.category)],
    [locale.periodicGroupPeriod, `${e.group ?? '–'} · ${e.period} · ${e.block}`],
    [locale.periodicConfiguration, e.configuration],
    [locale.periodicState, stateName(e)],
    [locale.periodicElectronegativity, formatValue('electronegativity', e.electronegativity)],
    [locale.periodicRadius, formatValue('radius', e.radius)],
    [locale.periodicIonization, formatValue('ionization', e.ionization)],
    [locale.periodicAffinity, formatValue('affinity', e.affinity)],
    [locale.periodicOxidation, e.oxidationStates || locale.periodicNoData],
    [locale.periodicMelting, formatValue('melting', e.melting)],
    [locale.periodicBoiling, formatValue('boiling', e.boiling)],
    [locale.periodicDensity, formatValue('density', e.density)],
    [locale.periodicYear, formatValue('year', e.year)],
  ] as [string, string][]
})

defineExpose({
  /** Resolves with the elements once loaded */
  elements: () => loadElements(),
})
</script>

<template>
  <div class="m3-periodic-table flex min-w-0 flex-col gap-3">
    <div v-if="toolbar" class="flex flex-wrap items-center gap-2">
      <MSearchField
        class="min-w-48 flex-1"
        :model-value="search"
        :placeholder="locale.periodicSearch"
        clearable
        @update:model-value="setSearch($event ?? '')"
      />
      <MSelect
        class="w-56"
        :label="locale.periodicColorBy"
        :options="colorOptions"
        :model-value="colorMode"
        @update:model-value="setColor($event as 'category' | ElementProperty)"
      />
    </div>

    <div class="m3-periodic-scroll overflow-x-auto pb-1">
      <div
        ref="grid"
        class="m3-periodic-grid grid gap-[3px]"
        dir="ltr"
        role="grid"
        :aria-label="locale.periodicLabel"
        :style="{ gridTemplateColumns: `repeat(18, minmax(${cellSize}px, 1fr))`, minWidth: `${cellSize * 18 + 3 * 17}px` }"
      >
        <!-- Group numbers -->
        <div
          v-for="g in 18"
          :key="'g' + g"
          class="m3-periodic-group text-center text-label-small text-on-surface-variant tabular-nums"
          :style="{ gridColumn: g, gridRow: g === 1 || g === 18 ? 1 : g === 2 || g >= 13 ? 2 : 4 }"
          aria-hidden="true"
        >{{ g }}</div>

        <!-- The selected element, large, in the gap above the transition metals -->
        <div v-if="inset" class="m3-periodic-inset flex min-w-0 items-center gap-3 p-1" style="grid-column: 3 / 13; grid-row: 2 / 4" aria-live="polite">
          <template v-if="current">
            <div class="m3-periodic-big flex shrink-0 flex-col justify-between rounded-lg p-2" :style="cellStyle(current)">
              <span class="text-label-medium tabular-nums">{{ current.z }}</span>
              <span class="text-center text-display-small font-medium leading-none">{{ current.symbol }}</span>
              <span class="truncate text-center text-label-small">{{ massText(current) }}</span>
            </div>
            <div class="flex min-w-0 flex-col">
              <span class="truncate text-title-large text-on-surface">{{ nameOf(current) }}</span>
              <span class="truncate text-body-medium text-on-surface-variant">{{ categoryName(current.category) }} · {{ stateName(current) }}</span>
              <span class="truncate font-mono text-body-medium text-on-surface" dir="ltr">{{ current.configuration }}</span>
              <span v-if="prop" class="truncate text-body-medium text-primary">{{ propertyName(prop) }}: {{ formatValue(prop, current[prop]) }}</span>
            </div>
          </template>
          <span v-else class="text-body-medium text-on-surface-variant">{{ locale.periodicSelectHint }}</span>
        </div>

        <!-- Placeholders for the f-block in groups 3 -->
        <div class="m3-periodic-fslot" style="grid-column: 3; grid-row: 7" aria-hidden="true">57–71</div>
        <div class="m3-periodic-fslot" style="grid-column: 3; grid-row: 8" aria-hidden="true">89–103</div>
        <div class="h-2" style="grid-column: 1; grid-row: 9" aria-hidden="true" />
        <div class="m3-periodic-frow-label" style="grid-column: 1 / 3; grid-row: 10" aria-hidden="true">{{ locale.periodicLanthanide }}</div>
        <div class="m3-periodic-frow-label" style="grid-column: 1 / 3; grid-row: 11" aria-hidden="true">{{ locale.periodicActinide }}</div>

        <button
          v-for="c in cells"
          :key="c.z"
          type="button"
          role="gridcell"
          class="m3-periodic-cell"
          :class="{ 'is-selected': selected === c.z, 'is-dim': c.e && filtering && !matches(c.e), 'is-loading': !c.e, 'is-unknown': !!c.e && !!prop && ramp(c.e) == null }"
          :style="[{ gridColumn: c.col, gridRow: c.row + 1 }, c.e ? cellStyle(c.e) : {}]"
          :data-z="c.z"
          :tabindex="c.z === focusZ ? 0 : -1"
          :aria-label="cellAria(c)"
          :aria-selected="selected === c.z"
          :disabled="!c.e || undefined"
          @click="c.e && pick(c.e)"
          @keydown="onCellKey($event, c.z)"
          @focus="focusZ = c.z"
        >
          <slot v-if="c.e" name="cell" :element="c.e" :name="nameOf(c.e)" :selected="selected === c.z">
            <span class="m3-periodic-z tabular-nums">{{ c.z }}</span>
            <span class="m3-periodic-symbol">{{ c.e.symbol }}</span>
            <span class="m3-periodic-name">{{ nameOf(c.e) }}</span>
          </slot>
        </button>
      </div>
    </div>

    <template v-if="legend">
      <div v-if="!prop" class="flex flex-wrap gap-2" role="group" :aria-label="locale.periodicCategory">
        <MChip
          v-for="cat in ELEMENT_CATEGORIES"
          :key="cat"
          type="filter"
          :selected="!!shown && shown.includes(cat)"
          @click="toggleCategory(cat)"
        >
          <span class="me-1.5 inline-block size-3 rounded-full align-[-1px]" :style="{ backgroundColor: CATEGORY_COLORS[cat][0], outline: '1px solid var(--color-outline-variant)' }" />{{ categoryName(cat) }}
        </MChip>
      </div>
      <div v-else-if="range" class="flex items-center gap-3 text-label-medium text-on-surface-variant">
        <span class="tabular-nums">{{ formatValue(prop, range.min) }}</span>
        <span class="m3-periodic-ramp h-3 min-w-24 flex-1 rounded-full" aria-hidden="true" />
        <span class="tabular-nums">{{ formatValue(prop, range.max) }}</span>
        <span v-if="useLog" class="rounded-sm bg-surface-container-high px-1.5 py-0.5">log</span>
      </div>
    </template>

    <template v-if="details">
      <slot name="detail" :element="current" :name="current ? nameOf(current) : ''">
        <div v-if="current" class="m3-periodic-details rounded-xl bg-surface-container-low p-4">
          <div class="mb-3 flex items-baseline gap-2">
            <span class="text-title-large text-on-surface">{{ nameOf(current) }}</span>
            <span class="text-title-medium text-on-surface-variant">{{ current.symbol }}</span>
          </div>
          <dl class="m3-periodic-dl grid gap-x-6 gap-y-2">
            <div v-for="[k, v] in detailRows" :key="k" class="flex min-w-0 flex-col">
              <dt class="text-label-medium text-on-surface-variant">{{ k }}</dt>
              <dd class="truncate text-body-large text-on-surface" :title="v">{{ v }}</dd>
            </div>
          </dl>
        </div>
      </slot>
    </template>
  </div>
</template>

<style>
.m3-periodic-table {
  container-type: inline-size;
}
.m3-periodic-cell {
  position: relative;
  display: flex;
  min-width: 0;
  aspect-ratio: 1 / 1.08;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: var(--radius-xs, 4px);
  background-color: var(--color-surface-container-high);
  color: var(--color-on-surface);
  cursor: pointer;
  transition: opacity 150ms, transform 150ms, border-radius 150ms;
}
.m3-periodic-cell::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background-color: currentColor;
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms;
}
.m3-periodic-cell:hover::before {
  opacity: 0.08;
}
.m3-periodic-cell:active::before,
.m3-periodic-cell.is-selected {
  border-radius: var(--radius-md, 12px);
  box-shadow: 0 0 0 2px var(--color-surface), 0 0 0 4px var(--color-on-surface);
  z-index: 1;
}
.m3-periodic-cell.is-dim {
  opacity: 0.22;
}
.m3-periodic-cell.is-unknown {
  background-color: transparent;
  color: var(--color-on-surface-variant);
  outline: 1px dashed var(--color-outline-variant);
  outline-offset: -1px;
}
.m3-periodic-cell.is-loading {
  cursor: default;
  background-color: var(--color-surface-container);
}
.m3-periodic-z {
  position: absolute;
  top: 2px;
  inset-inline-start: 4px;
  font-size: 9px;
  line-height: 1;
  opacity: 0.8;
}
.m3-periodic-symbol {
  margin-top: 4px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1;
}
.m3-periodic-name {
  display: none;
  max-width: 100%;
  padding-inline: 2px;
  margin-top: 3px;
  overflow: hidden;
  font-size: 9px;
  line-height: 1.1;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@container (min-width: 960px) {
  .m3-periodic-symbol {
    font-size: 18px;
  }
  .m3-periodic-name {
    display: block;
  }
  .m3-periodic-z {
    font-size: 10px;
  }
}
.m3-periodic-group {
  align-self: end;
  padding-bottom: 2px;
}
.m3-periodic-fslot {
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed var(--color-outline-variant);
  border-radius: var(--radius-xs, 4px);
  color: var(--color-on-surface-variant);
  font-size: 9px;
  text-align: center;
}
.m3-periodic-frow-label {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-inline-end: 6px;
  color: var(--color-on-surface-variant);
  font-size: 11px;
}
.m3-periodic-big {
  width: 92px;
  height: 100%;
  max-height: 108px;
  min-height: 84px;
}
.m3-periodic-ramp {
  background: linear-gradient(to right, color-mix(in srgb, var(--color-primary) 8%, var(--color-surface-container-highest)), var(--color-primary));
}
.m3-periodic-cell:focus-visible {
  outline: 3px solid var(--color-secondary);
  outline-offset: 1px;
  z-index: 1;
}
.m3-periodic-dl {
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
}
</style>
