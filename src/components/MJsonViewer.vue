<script setup lang="ts">
/**
 * A read-only, recursively expandable tree view for inspecting JSON-compatible data.
 */
import { ref, computed } from 'vue'
import MIcon from './MIcon.vue'
import { useLocale } from '../composables/useLocale'
import { countLabel } from '../composables/_countLabel'
import { globalDefault } from '../composables/_useDefaults'
import { isExpressiveEditor, type EditorVariant } from '../composables/_editorSurface'
import { FAST_SPATIAL, useSpring } from '../composables/_useSpring'

export interface JsonViewerLabels {
  /** An array's size: a template with `{count}` (plural blocks allowed, see `formatMessage`), or a bare word shown after the number */
  elements?: string
  /** An object's size, same format as `elements` */
  fields?: string
}

const locale = useLocale()

const props = withDefaults(
  defineProps<{
    /** Data to display (any JSON-compatible value) */
    data: unknown
    /** Name for the root node */
    rootName?: string
    /** Levels to expand by default */
    expandDepth?: number
    /** Overrides for the collapsed-node summary text (see `JsonViewerLabels`) — defaults come from useLocale() */
    labels?: JsonViewerLabels
    /**
     * The look: `'standard'` (default) is the outlined box; `'expressive'` a tonal tile with pill toggles whose
     * chevron turns on a spring, count pills on collapsed nodes and tonal booleans / nulls; `'expressive-contained'`
     * puts the tree in a surface tile inside a tonal frame. Not an M3 spec component: built from the M3 Expressive
     * vocabulary. `createM3UI({ expressive: true })` makes `'expressive'` the default
     */
    variant?: EditorVariant
    /** @internal — used by recursive instances */
    _depth?: number
    /** @internal — the tile inside an `expressive-contained` frame */
    _tile?: boolean
  }>(),
  { rootName: 'root', expandDepth: 2, _depth: 0, _tile: false, variant: () => globalDefault('MJsonViewer', 'variant', 'standard') },
)

const l = computed<Required<JsonViewerLabels>>(() => ({
  elements: locale.jsonElements,
  fields: locale.jsonFields,
  ...props.labels,
}))

const expanded = ref(props._depth < props.expandDepth)

const x = computed(() => isExpressiveEditor(props.variant))
/** The contained look's frame: the tree itself is a child instance drawn as the tile */
const frame = computed(() => props.variant === 'expressive-contained' && props._depth === 0 && !props._tile)
const rootClass = computed(() => {
  if (props._depth !== 0) return ''
  if (!x.value) return 'rounded-lg border border-outline-variant bg-surface-container-lowest p-3'
  return props._tile ? 'm3-editor-x rounded-lg-increased bg-surface p-4' : 'm3-editor-x rounded-xl bg-surface-container-low p-4'
})
// The expressive chevron turns on a spring (FastSpatial, the app's motion scheme)
const chevron = ref<HTMLElement | null>(null)
useSpring(
  () => [expanded.value ? 90 : 0],
  ([deg]) => { if (chevron.value) chevron.value.style.transform = `rotate(${deg}deg)` },
  FAST_SPATIAL,
)

const dataType = computed(() => {
  if (props.data === null) return 'null'
  if (Array.isArray(props.data)) return 'array'
  return typeof props.data
})

const isExpandable = computed(() => dataType.value === 'object' || dataType.value === 'array')

const entries = computed(() => {
  if (dataType.value === 'array') {
    return (props.data as unknown[]).map((v, i) => ({ key: String(i), value: v }))
  }
  if (dataType.value === 'object' && props.data) {
    return Object.entries(props.data as Record<string, unknown>).map(([k, v]) => ({ key: k, value: v }))
  }
  return []
})

const childCount = computed(() => entries.value.length)

const bracketOpen = computed(() => (dataType.value === 'array' ? '[' : '{'))
const bracketClose = computed(() => (dataType.value === 'array' ? ']' : '}'))

function valueClass(val: unknown) {
  if (val === null) return 'text-on-surface-variant italic'
  switch (typeof val) {
    case 'string': return 'text-success'
    case 'number': return 'text-primary'
    case 'boolean': return 'text-tertiary'
    default: return 'text-on-surface'
  }
}

/** Expressive primitives: booleans and nulls as small tonal pills */
function valueClassX(val: unknown) {
  if (val === null) return 'rounded-sm bg-surface-container-highest px-1.5 text-on-surface-variant italic'
  if (typeof val === 'boolean') return 'rounded-sm bg-tertiary-container px-1.5 text-on-tertiary-container'
  return valueClass(val)
}

function formatValue(val: unknown) {
  if (typeof val === 'string') return `"${val}"`
  if (val === null) return 'null'
  if (val === undefined) return 'undefined'
  return String(val)
}
</script>

<template>
  <div v-if="frame" dir="ltr" class="m3-editor-x m3-editor-x-contained rounded-xl-increased bg-surface-container p-2" data-variant="expressive-contained">
    <MJsonViewer :data="data" :root-name="rootName" :expand-depth="expandDepth" :labels="labels" variant="expressive-contained" _tile />
  </div>
  <div v-else dir="ltr" class="font-mono text-body-small leading-relaxed" :class="rootClass" :data-variant="x && _depth === 0 && !_tile ? variant : undefined">
    <!-- Expandable node -->
    <template v-if="isExpandable && x">
      <button
        type="button"
        :aria-expanded="expanded"
        class="group inline-flex cursor-pointer items-center gap-1 rounded-full py-0.5 pe-2 ps-0.5 transition-[background-color,border-radius] duration-150 hover:bg-on-surface/8 active:rounded-md focus-visible:outline-2 focus-visible:outline-secondary"
        data-json-toggle
        @click="expanded = !expanded"
      >
        <span ref="chevron" class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container" data-json-chevron>
          <MIcon name="chevron_right" :size="16" />
        </span>
        <span v-if="_depth === 0 || rootName" class="font-medium text-tertiary">{{ _depth === 0 ? rootName : '' }}</span>
        <span class="text-on-surface-variant">{{ bracketOpen }}</span>
        <span v-if="!expanded" class="rounded-full bg-surface-container-highest px-2 font-sans text-label-small text-on-surface-variant" data-json-count>
          {{ countLabel(dataType === 'array' ? l.elements : l.fields, childCount, locale.lang) }}
        </span>
        <span v-if="!expanded" class="text-on-surface-variant">{{ bracketClose }}</span>
      </button>

      <div v-if="expanded" class="ms-2.5 rounded-es-md border-s-2 border-secondary-container ps-3">
        <div v-for="entry in entries" :key="entry.key" class="flex items-start">
          <span class="shrink-0 text-primary">{{ dataType === 'array' ? '' : `"${entry.key}"` }}</span>
          <span v-if="dataType !== 'array'" class="me-1 shrink-0 text-on-surface-variant">:</span>
          <MJsonViewer
            v-if="entry.value !== null && (typeof entry.value === 'object')"
            :data="entry.value"
            :root-name="entry.key"
            :expand-depth="expandDepth"
            :labels="labels"
            :variant="variant"
            :_depth="_depth + 1"
          />
          <span v-else :class="valueClassX(entry.value)">{{ formatValue(entry.value) }}</span>
        </div>
      </div>
      <span v-if="expanded" class="ms-2.5 text-on-surface-variant">{{ bracketClose }}</span>
    </template>

    <!-- Expandable node -->
    <template v-else-if="isExpandable">
      <button
        type="button"
        :aria-expanded="expanded"
        class="group inline-flex cursor-pointer items-center gap-0.5 rounded px-0.5 hover:bg-on-surface/6"
        @click="expanded = !expanded"
      >
        <MIcon
          :name="expanded ? 'expand_more' : 'chevron_right'"
          :size="16"
          class="text-on-surface-variant transition-transform duration-100"
        />
        <span v-if="_depth === 0 || rootName" class="text-tertiary">{{ _depth === 0 ? rootName : '' }}</span>
        <span class="text-on-surface-variant">{{ bracketOpen }}</span>
        <span v-if="!expanded" class="text-on-surface-variant/60">
          {{ countLabel(dataType === 'array' ? l.elements : l.fields, childCount, locale.lang) }}
        </span>
        <span v-if="!expanded" class="text-on-surface-variant">{{ bracketClose }}</span>
      </button>

      <div v-if="expanded" class="ml-5 border-l border-outline-variant/40 pl-2">
        <div v-for="entry in entries" :key="entry.key" class="flex items-start">
          <span class="shrink-0 text-primary">{{ dataType === 'array' ? '' : `"${entry.key}"` }}</span>
          <span v-if="dataType !== 'array'" class="shrink-0 text-on-surface-variant mr-1">:</span>

          <!-- Recursive child -->
          <MJsonViewer
            v-if="entry.value !== null && (typeof entry.value === 'object')"
            :data="entry.value"
            :root-name="entry.key"
            :expand-depth="expandDepth"
            :labels="labels"
            :variant="variant"
            :_depth="_depth + 1"
          />
          <!-- Primitive value -->
          <span v-else :class="valueClass(entry.value)">{{ formatValue(entry.value) }}</span>
        </div>
      </div>
      <span v-if="expanded" class="ml-5 text-on-surface-variant">{{ bracketClose }}</span>
    </template>

    <!-- Primitive root -->
    <template v-else>
      <span :class="x ? valueClassX(data) : valueClass(data)">{{ formatValue(data) }}</span>
    </template>
  </div>
</template>
