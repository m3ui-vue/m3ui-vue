<script setup lang="ts">
/**
 * The legend of an MFloorPlan's statuses: each one's color, icon and name, how many tables have it, and optionally
 * how many seats are taken. With `interactive`, picking a status highlights its tables on the plan (the rest dim) and
 * picking it again clears it. Inside the plan's `#overlay` slot it finds the plan by itself; anywhere else, pass the
 * plan's template ref as `plan`. Not an M3 spec component.
 *
 * @slot item One status: `{ statusKey, status, tables, seats, active }`
 * @slot end After the statuses (after the seats summary)
 */
import { computed, inject } from 'vue'
import { FLOOR_PLAN_KEY, type FloorPlanContext } from '../composables/useFloorPlan'
import { useLocale, formatMessage } from '../composables/useLocale'
import type { FloorStatus } from './MFloorPlan.vue'
import MIcon from './MIcon.vue'
import { TOUCH_TARGET } from '../composables/_touchTarget'

const props = withDefaults(defineProps<{
  /** The plan: its template ref (or its `context`). Not needed inside the plan's slots */
  plan?: { context: FloorPlanContext } | FloorPlanContext | null
  /** How many tables have each status */
  counts?: boolean
  /** The seats taken out of all of them (from the tables' `activeSeats`) */
  seats?: boolean
  /** Picking a status highlights its tables on the plan */
  interactive?: boolean
  /** Only these status keys, in this order (default: every status the plan knows) */
  only?: string[]
  orientation?: 'horizontal' | 'vertical'
}>(), {
  plan: null,
  counts: true,
  seats: false,
  interactive: false,
  orientation: 'horizontal',
})

const emit = defineEmits<{
  /** A status was picked (interactive), or `null` when it was picked again to clear the highlight */
  select: [key: string | null]
}>()

const injected = inject(FLOOR_PLAN_KEY, null)
const ctx = computed<FloorPlanContext | null>(() => {
  const p = props.plan
  if (p && 'context' in p) return p.context
  return (p as FloorPlanContext | null) ?? injected
})
const locale = useLocale()

const ROLES = new Set(['primary', 'secondary', 'tertiary', 'error', 'success'])
/** The swatch: the status's color as its tables wear it (`surface` is the plain table) */
function swatch(st: FloorStatus) {
  if (st.color === 'surface') return { background: 'var(--color-surface-container-highest)', borderColor: 'var(--color-outline)' }
  const c = ROLES.has(st.color) ? `var(--color-${st.color})` : st.color
  return { background: c, borderColor: c }
}

const items = computed(() => {
  const c = ctx.value
  if (!c) return []
  const all = c.statuses.value
  const keys = (props.only ?? Object.keys(all)).filter((k) => all[k])
  return keys.map((key) => ({ key, status: all[key]!, ...(c.stats.value.byStatus[key] ?? { tables: 0, seats: 0, ids: [] }) }))
})

/** The status whose tables are highlighted now: when the highlight is exactly them */
const activeKey = computed(() => {
  const c = ctx.value
  const h = c?.highlight.value
  if (!c || !h?.length) return null
  for (const it of items.value) {
    if (it.ids.length === h.length && it.ids.every((id) => h.includes(id))) return it.key
  }
  return null
})

function pick(key: string) {
  const c = ctx.value
  if (!c || !props.interactive) return
  if (activeKey.value === key) {
    c.highlight.value = null
    emit('select', null)
    return
  }
  const ids = items.value.find((it) => it.key === key)?.ids ?? []
  // A status no table has highlights nothing rather than dimming the whole plan
  c.highlight.value = ids.length ? ids : null
  emit('select', key)
}
</script>

<template>
  <div
    v-if="ctx"
    class="m3-floor-plan-legend flex gap-x-4 gap-y-1"
    :class="orientation === 'vertical' ? 'flex-col' : 'flex-wrap items-center'"
    role="group"
    :aria-label="locale.floorLegend"
  >
    <template v-for="it in items" :key="it.key">
      <slot name="item" :status-key="it.key" :status="it.status" :tables="it.tables" :seats="it.seats" :active="activeKey === it.key">
        <component
          :is="interactive ? 'button' : 'div'"
          :type="interactive ? 'button' : undefined"
          class="m3-floor-legend-item relative flex min-h-8 items-center gap-2 rounded-full pe-3 ps-1.5 text-label-large text-on-surface-variant outline-none"
          :class="[
            interactive && TOUCH_TARGET,
            interactive && 'cursor-pointer focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3',
            activeKey === it.key && 'bg-secondary-container text-on-secondary-container',
          ]"
          :aria-pressed="interactive ? activeKey === it.key : undefined"
          @click="pick(it.key)"
        >
          <span class="flex size-5 shrink-0 items-center justify-center rounded-full border" :style="swatch(it.status)">
            <MIcon v-if="it.status.icon" :name="it.status.icon" :size="12" :style="{ color: it.status.color === 'surface' ? undefined : `var(--color-on-${it.status.color})` }" />
          </span>
          <span>{{ it.status.label }}</span>
          <span v-if="counts" class="text-label-medium tabular-nums opacity-80">{{ it.tables }}</span>
        </component>
      </slot>
    </template>
    <span v-if="seats && ctx.stats.value.seats" class="m3-floor-legend-seats flex min-h-8 items-center gap-1.5 text-label-large text-on-surface-variant">
      <MIcon name="chair" :size="18" />
      {{ formatMessage(locale.floorSeatsTaken, { taken: String(ctx.stats.value.taken), total: String(ctx.stats.value.seats) }, locale.lang) }}
    </span>
    <slot name="end" />
  </div>
</template>

<style>
@layer base {
  /* The state layer of an interactive item: 8% hover, 10% press (on-surface-variant, or its container's content) */
  button.m3-floor-legend-item::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background-color: currentColor;
    opacity: 0;
    transition: opacity 150ms;
    pointer-events: none;
  }
  button.m3-floor-legend-item:hover::before {
    opacity: 0.08;
  }
  button.m3-floor-legend-item:active::before {
    opacity: 0.1;
  }
}
</style>
