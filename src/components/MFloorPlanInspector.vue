<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * Edits what's picked on an MFloorPlan: a table (name, seats, shape, angle; split it if merged), several tables (merge
 * them), a zone (name, color), a wall (thickness, delete a corner) or decor (text, size, angle, a door's side); duplicate and delete.
 * A slot per kind adds fields of your own below the built-in ones, with an `update` to change the item (an undo step).
 * Inside the plan's `#overlay` slot it finds the plan by itself; anywhere else, pass the plan's template ref as `plan`.
 * Not an M3 spec component.
 *
 * @slot table Below a table's fields: `{ table, update }`
 * @slot tables Below several picked tables: `{ ids }`
 * @slot area Below a zone's fields: `{ area, update }`
 * @slot wall Below a wall's fields: `{ wall, update }`
 * @slot decor Below a decor item's fields: `{ item, kind, update }`
 * @slot empty When nothing is picked
 */
import { computed, inject } from 'vue'
import { FLOOR_PLAN_KEY, floorDecorName, type FloorPlanContext } from '../composables/useFloorPlan'
import { useLocale, formatMessage } from '../composables/useLocale'
import type { FloorArea, FloorDecor, FloorTable, FloorWall } from './MFloorPlan.vue'
import MButton from './MButton.vue'
import MIcon from './MIcon.vue'
import MPropertyGrid, { type PropertyField } from './MPropertyGrid.vue'
import { TOUCH_TARGET } from '../composables/_touchTarget'

const props = withDefaults(defineProps<{
  /** The plan: its template ref (or its `context`). Not needed inside the plan's slots */
  plan?: { context: FloorPlanContext } | FloorPlanContext | null
  /** Colors offered for zones: M3 color roles or CSS colors */
  zoneColors?: string[]
  /** Merge and split buttons */
  merging?: boolean
  /** M3 Expressive's tonal fields (passed to its MPropertyGrid) */
  tonal?: boolean
}>(), {
  plan: null,
  zoneColors: () => ['secondary', 'tertiary', 'primary', 'success', 'error'],
  merging: true,
  tonal: () => globalDefault('MFloorPlanInspector', 'tonal', false),
})

const injected = inject(FLOOR_PLAN_KEY, null)
const ctx = computed<FloorPlanContext | null>(() => {
  const p = props.plan
  if (p && 'context' in p) return p.context
  return (p as FloorPlanContext | null) ?? injected
})
const locale = useLocale()

const table = computed(() => {
  const c = ctx.value
  if (!c || c.picked.value || c.selection.value.length !== 1) return undefined
  return c.tables.value.find((t) => t.id === c.selection.value[0])
})
const many = computed(() => (ctx.value && !ctx.value.picked.value && ctx.value.selection.value.length > 1 ? ctx.value.selection.value : null))
const area = computed(() => (ctx.value?.picked.value?.kind === 'area' ? ctx.value.areas.value.find((a) => a.id === ctx.value!.picked.value!.id) : undefined))
const wall = computed(() => (ctx.value?.picked.value?.kind === 'wall' ? ctx.value.walls.value.find((w) => w.id === ctx.value!.picked.value!.id) : undefined))
const vertex = computed(() => ctx.value?.picked.value?.vertex)
const item = computed(() => (ctx.value?.picked.value?.kind === 'decor' ? ctx.value.decor.value.find((d) => d.id === ctx.value!.picked.value!.id) : undefined))
const kind = computed(() => (item.value ? ctx.value!.kinds.value[item.value.kind] : undefined))
const mergeOf = computed(() => (table.value ? ctx.value!.merges.value.find((m) => m.tables.includes(table.value!.id)) : undefined))

const upTable = (p: Partial<FloorTable>) => ctx.value!.update('table', table.value!.id, p)
const upArea = (p: Partial<FloorArea>) => ctx.value!.update('area', area.value!.id, p)
const upWall = (p: Partial<FloorWall>) => ctx.value!.update('wall', wall.value!.id, p)
const upDecor = (p: Partial<FloorDecor>) => ctx.value!.update('decor', item.value!.id, p)
const ROLES = new Set(['primary', 'secondary', 'tertiary', 'error', 'success', 'surface'])
const swatch = (c: string) => (ROLES.has(c) ? `var(--color-${c})` : c)
function deleteCorner() {
  ctx.value!.removeSelected()
}
// Sizes in the plan's unit when it has one (measure), else in plan units
const unit = computed(() => ctx.value?.measure?.value)
const shown = (v: number) => (unit.value ? Number((v / unit.value.per).toFixed(unit.value.decimals ?? 2)) : Math.round(v))
const kept = (v: number | null) => (v === null ? null : unit.value ? v * unit.value.per : v)
const sizeLabel = (l: string) => (unit.value ? `${l} (${unit.value.unit})` : l)
const sizeStep = computed(() => (unit.value ? 10 ** -(unit.value.decimals ?? 2) : 1))
const sizeMin = (v: number) => (unit.value ? v / unit.value.per : v)

// ── The fields, drawn by MPropertyGrid: per kind a schema and a model read off the picked item; each edit maps back
// to one ctx.update (one undo step) ──
type Model = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'number' ? v : null)
const sizeField = (key: 'width' | 'height', min: number): PropertyField =>
  ({ key, label: sizeLabel(key === 'width' ? locale.floorWidth : locale.floorHeight), type: 'number', min: sizeMin(min), step: sizeStep.value })
const angleField = (): PropertyField => ({ key: 'rotation', label: locale.floorAngle, type: 'slider', min: 0, max: 345, step: 15, unit: '°' })

const tableSchema = computed<PropertyField[]>(() => [
  { key: 'label', label: locale.floorLabel, type: 'text' },
  { key: 'seats', label: locale.floorSeatsField, type: 'number', min: 0, max: 40 },
  { key: 'shape', label: locale.floorShape, type: 'segmented', options: [{ value: 'round', label: locale.floorRound }, { value: 'square', label: locale.floorSquare }, { value: 'rect', label: locale.floorLong }] },
  sizeField('width', 20),
  sizeField('height', 20),
  angleField(),
])
const tableModel = computed<Model>(() => {
  const t = table.value
  if (!t || !ctx.value) return {}
  const size = ctx.value.tableSize(t)
  return { label: t.label, seats: t.seats ?? 0, shape: t.shape ?? 'square', width: shown(size.w), height: shown(size.h), rotation: t.rotation ?? 0 }
})
function onTable(path: string, v: unknown) {
  const size = ctx.value!.tableSize(table.value!)
  // A new seat count or shape goes back to that table's own size; a size sets both sides, so the other stays put
  if (path === 'label') upTable({ label: String(v ?? '') })
  else if (path === 'seats') upTable({ seats: num(v) ?? 0, width: undefined, height: undefined })
  else if (path === 'shape') upTable({ shape: v as FloorTable['shape'], width: undefined, height: undefined })
  else if (path === 'width') upTable({ width: kept(num(v)) ?? undefined, height: num(v) === null ? undefined : size.h })
  else if (path === 'height') upTable({ height: kept(num(v)) ?? undefined, width: num(v) === null ? undefined : size.w })
  else if (path === 'rotation') upTable({ rotation: v as number })
}

const areaSchema = computed<PropertyField[]>(() => [
  { key: 'label', label: locale.floorLabel, type: 'text' },
  { key: 'color', label: locale.floorColor, type: 'custom' },
  // A zone of any shape is sized by its corners
  { ...sizeField('width', 10), hidden: !!area.value?.points },
  { ...sizeField('height', 10), hidden: !!area.value?.points },
])
const areaModel = computed<Model>(() => {
  const a = area.value
  return a ? { label: a.label ?? '', color: a.color ?? 'secondary', width: shown(a.width), height: shown(a.height) } : {}
})
function onArea(path: string, v: unknown) {
  const a = area.value!
  if (path === 'label') upArea({ label: String(v ?? '') })
  else if (path === 'color') upArea({ color: v as string })
  else if (path === 'width') upArea({ width: kept(num(v)) ?? a.width })
  else if (path === 'height') upArea({ height: kept(num(v)) ?? a.height })
}

const wallSchema = computed<PropertyField[]>(() => [{ key: 'thickness', label: locale.floorThickness, type: 'slider', min: 2, max: 30, step: 1 }])
const wallModel = computed<Model>(() => (wall.value ? { thickness: wall.value.thickness ?? 8 } : {}))
function onWall(path: string, v: unknown) {
  if (path === 'thickness') upWall({ thickness: v as number })
}

const decorSchema = computed<PropertyField[]>(() => [
  { key: 'label', label: locale.floorLabel, type: 'text' },
  sizeField('width', 4),
  sizeField('height', 4),
  angleField(),
])
const decorModel = computed<Model>(() => {
  const d = item.value
  if (!d) return {}
  return { label: d.label ?? '', width: shown(d.width ?? kind.value?.width ?? 40), height: shown(d.height ?? kind.value?.height ?? 40), rotation: d.rotation ?? 0 }
})
function onDecor(path: string, v: unknown) {
  if (path === 'label') upDecor({ label: String(v ?? '') || undefined })
  else if (path === 'width') upDecor({ width: kept(num(v)) ?? undefined })
  else if (path === 'height') upDecor({ height: kept(num(v)) ?? undefined })
  else if (path === 'rotation') upDecor({ rotation: v as number })
}
</script>

<template>
  <div v-if="ctx" class="m3-floor-plan-inspector flex flex-col gap-3">
    <!-- A table -->
    <template v-if="table">
      <div class="flex items-center gap-2 text-title-small"><MIcon name="table_restaurant" :size="18" />{{ formatMessage(locale.floorTableN, { label: table.label }, locale.lang) }}</div>
      <MPropertyGrid :schema="tableSchema" :model-value="tableModel" layout="stacked" :tonal="tonal" @change="onTable" />
      <slot name="table" :table="table" :update="upTable" />
      <div class="flex flex-wrap gap-2">
        <MButton variant="tonal" :icon="table.locked ? 'lock' : 'lock_open'" :aria-pressed="!!table.locked" @click="upTable({ locked: !table.locked || undefined })">{{ locale.floorLocked }}</MButton>
        <MButton v-if="merging && mergeOf" variant="tonal" icon="call_split" @click="ctx.split(mergeOf.id)">{{ locale.floorSplit }} · {{ mergeOf.label }}</MButton>
        <MButton variant="text" icon="content_copy" @click="ctx.duplicate()">{{ locale.floorDuplicate }}</MButton>
        <MButton variant="text" color="error" icon="delete" @click="ctx.removeSelected()">{{ locale.floorDelete }}</MButton>
      </div>
    </template>

    <!-- Several tables -->
    <template v-else-if="many">
      <div class="flex items-center gap-2 text-title-small"><MIcon name="select_all" :size="18" />{{ formatMessage(locale.floorTablesPicked, { n: String(many.length) }, locale.lang) }}</div>
      <slot name="tables" :ids="many" />
      <div class="flex flex-wrap gap-2">
        <MButton v-if="merging" variant="tonal" icon="join" @click="ctx.merge(many)">{{ locale.floorMerge }}</MButton>
        <MButton variant="text" icon="content_copy" @click="ctx.duplicate()">{{ locale.floorDuplicate }}</MButton>
        <MButton variant="text" color="error" icon="delete" @click="ctx.removeSelected()">{{ locale.floorDelete }}</MButton>
      </div>
    </template>

    <!-- A zone -->
    <template v-else-if="area">
      <div class="flex items-center gap-2 text-title-small"><MIcon name="crop_square" :size="18" />{{ locale.floorZone }}</div>
      <MPropertyGrid :schema="areaSchema" :model-value="areaModel" layout="stacked" :tonal="tonal" @change="onArea">
        <template #field-color="{ labelId }">
          <!-- With a finger, each swatch takes a 48px touch, and they spread out so those don't overlap -->
          <div class="flex flex-wrap gap-2 pointer-coarse:gap-4" role="group" :aria-labelledby="labelId">
            <button
              v-for="c in zoneColors"
              :key="c"
              type="button"
              class="relative size-8 rounded-full border border-outline-variant outline-offset-2"
              :class="[TOUCH_TARGET, (area.color ?? 'secondary') === c ? 'outline-2 outline-primary' : 'outline-2 outline-transparent']"
              :style="{ background: swatch(c) }"
              :aria-label="`${locale.floorColor} ${c}`"
              :aria-pressed="(area.color ?? 'secondary') === c"
              @click="onArea('color', c)"
            />
          </div>
        </template>
      </MPropertyGrid>
      <p v-if="area.points" class="text-body-small text-on-surface-variant">{{ locale.floorShapeHint }}</p>
      <slot name="area" :area="area" :update="upArea" />
      <div class="flex flex-wrap gap-2">
        <MButton variant="tonal" :icon="area.locked ? 'lock' : 'lock_open'" :aria-pressed="!!area.locked" @click="upArea({ locked: !area.locked || undefined })">{{ locale.floorLocked }}</MButton>
        <MButton v-if="area.points && vertex !== undefined && area.points.length > 3" variant="tonal" icon="remove" @click="deleteCorner">{{ locale.floorDeleteCorner }}</MButton>
        <MButton variant="text" icon="content_copy" @click="ctx.duplicate()">{{ locale.floorDuplicate }}</MButton>
        <MButton variant="text" color="error" icon="delete" @click="ctx.removeSelected()">{{ locale.floorDelete }}</MButton>
      </div>
    </template>

    <!-- A wall -->
    <template v-else-if="wall">
      <div class="flex items-center gap-2 text-title-small"><MIcon name="timeline" :size="18" />{{ locale.floorWall }}</div>
      <MPropertyGrid :schema="wallSchema" :model-value="wallModel" layout="stacked" :tonal="tonal" @change="onWall" />
      <slot name="wall" :wall="wall" :update="upWall" />
      <div class="flex flex-wrap gap-2">
        <MButton variant="tonal" :icon="wall.locked ? 'lock' : 'lock_open'" :aria-pressed="!!wall.locked" @click="upWall({ locked: !wall.locked || undefined })">{{ locale.floorLocked }}</MButton>
        <MButton v-if="vertex !== undefined && wall.points.length > 2" variant="tonal" icon="remove" @click="deleteCorner">{{ locale.floorDeleteCorner }}</MButton>
        <MButton variant="text" color="error" icon="delete" @click="ctx.picked.value = { kind: 'wall', id: wall.id }; ctx.removeSelected()">{{ locale.floorDelete }}</MButton>
      </div>
    </template>

    <!-- Decor -->
    <template v-else-if="item">
      <div class="flex items-center gap-2 text-title-small"><MIcon :name="kind?.icon ?? 'category'" :size="18" />{{ floorDecorName(item.kind, ctx.kinds.value, locale) }}</div>
      <MPropertyGrid :schema="decorSchema" :model-value="decorModel" layout="stacked" :tonal="tonal" @change="onDecor" />
      <slot name="decor" :item="item" :kind="kind" :update="upDecor" />
      <div class="flex flex-wrap gap-2">
        <MButton variant="tonal" :icon="item.locked ? 'lock' : 'lock_open'" :aria-pressed="!!item.locked" @click="upDecor({ locked: !item.locked || undefined })">{{ locale.floorLocked }}</MButton>
        <MButton v-if="kind?.shape === 'door'" variant="tonal" icon="flip" :aria-pressed="!!item.flip" @click="upDecor({ flip: !item.flip || undefined })">{{ locale.floorFlip }}</MButton>
        <MButton variant="text" icon="content_copy" @click="ctx.duplicate()">{{ locale.floorDuplicate }}</MButton>
        <MButton variant="text" color="error" icon="delete" @click="ctx.removeSelected()">{{ locale.floorDelete }}</MButton>
      </div>
    </template>

    <slot v-else name="empty">
      <p class="text-body-small text-on-surface-variant">{{ locale.floorNothingPicked }}</p>
    </slot>
  </div>
</template>
