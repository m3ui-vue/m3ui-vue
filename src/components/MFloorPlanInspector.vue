<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * Edits what's picked on an MFloorPlan: a table (name, seats, shape, size, angle; split it if merged), several tables
 * (merge them), a zone (name, color, size), a wall (thickness, delete a corner) or decor (name, size, angle, a door's
 * side). A header names what's picked and holds its actions as icon buttons: lock, flip (doors), duplicate, delete
 * and close (on a phone's floating card, collapse instead). Sizes are in the plan's `measure` (cells, meters…) when it
 * has one. Every control takes a 48px touch.
 * A slot per kind adds fields of your own below the built-in ones, with an `update` to change the item (an undo step).
 * Inside the plan's `#overlay` slot it finds the plan by itself; anywhere else, pass the plan's template ref as `plan`.
 *
 * `placement`: `inline` (default) just the content, inside a container of yours; `side` a panel that's always there
 * (beside the plan, or below it on a phone), saying what to do while nothing is picked; `overlay` a floating card shown
 * only while something is picked, to put over the plan without taking room from it (a sibling of the plan, positioned
 * by you: not in its `#overlay` slot, which moves with the pan). On a phone the floating card is as wide as its
 * container and collapses to its header.
 * Not an M3 spec component.
 *
 * @slot table Below a table's fields: `{ table, update }`
 * @slot tables Below several picked tables: `{ ids }`
 * @slot area Below a zone's fields: `{ area, update }`
 * @slot wall Below a wall's fields: `{ wall, update }`
 * @slot decor Below a decor item's fields: `{ item, kind, update }`
 * @slot empty When nothing is picked (`inline` and `side`)
 */
import { computed, ref, useId, watch } from 'vue'
import { useFloorPlanContext, floorDecorName, type FloorPlanContext } from '../composables/useFloorPlan'
import { useLocale, formatMessage } from '../composables/useLocale'
import { useDevice } from '../composables/useDevice'
import { vTooltip } from '../directives/vTooltip'
import type { FloorArea, FloorDecor, FloorTable, FloorWall } from './MFloorPlan.vue'
import MButton from './MButton.vue'
import MButtonGroup from './MButtonGroup.vue'
import MIcon from './MIcon.vue'
import MIconButton from './MIconButton.vue'
import MNumberField from './MNumberField.vue'
import MSlider from './MSlider.vue'
import MTextField from './MTextField.vue'

const props = withDefaults(defineProps<{
  /** The plan: its template ref (or its `context`). Not needed inside the plan's slots */
  plan?: { context: FloorPlanContext } | FloorPlanContext | null
  /** Colors offered for zones: M3 color roles or CSS colors */
  zoneColors?: string[]
  /** Merge and split buttons */
  merging?: boolean
  /** M3 Expressive's tonal fields */
  tonal?: boolean
  /** `inline`: the content alone; `side`: an always-present panel; `overlay`: a floating card while something is picked */
  placement?: 'inline' | 'side' | 'overlay'
  /** Laid out for a phone (the floating card full width and collapsible). Default: the window is narrower than 768px */
  mobile?: boolean
}>(), {
  plan: null,
  zoneColors: () => ['secondary', 'tertiary', 'primary', 'success', 'error'],
  merging: true,
  tonal: () => globalDefault('MFloorPlanInspector', 'tonal', false),
  placement: 'inline',
  mobile: undefined,
})

const ctx = useFloorPlanContext(() => props.plan)
const locale = useLocale()
const { isMobile } = useDevice()
const phone = computed(() => props.mobile ?? isMobile.value)

const picked = computed(() => ctx.value?.picked.value ?? null)
const table = computed(() => {
  const c = ctx.value
  if (!c || c.picked.value || c.selection.value.length !== 1) return undefined
  return c.tables.value.find((t) => t.id === c.selection.value[0])
})
const many = computed(() => (ctx.value && !ctx.value.picked.value && ctx.value.selection.value.length > 1 ? ctx.value.selection.value : null))
const area = computed(() => (picked.value?.kind === 'area' ? ctx.value!.areas.value.find((a) => a.id === picked.value!.id) : undefined))
const wall = computed(() => (picked.value?.kind === 'wall' ? ctx.value!.walls.value.find((w) => w.id === picked.value!.id) : undefined))
const vertex = computed(() => picked.value?.vertex)
const item = computed(() => (picked.value?.kind === 'decor' ? ctx.value!.decor.value.find((d) => d.id === picked.value!.id) : undefined))
const kind = computed(() => (item.value ? ctx.value!.kinds.value[item.value.kind] : undefined))
const mergeOf = computed(() => (table.value ? ctx.value!.merges.value.find((m) => m.tables.includes(table.value!.id)) : undefined))
const hasPick = computed(() => !!(table.value || many.value || area.value || wall.value || item.value))

const upTable = (p: Partial<FloorTable>) => ctx.value!.update('table', table.value!.id, p)
const upArea = (p: Partial<FloorArea>) => ctx.value!.update('area', area.value!.id, p)
const upWall = (p: Partial<FloorWall>) => ctx.value!.update('wall', wall.value!.id, p)
const upDecor = (p: Partial<FloorDecor>) => ctx.value!.update('decor', item.value!.id, p)

// ── The header: what's picked, and its actions ──
const title = computed(() => {
  if (table.value) return formatMessage(locale.floorTableN, { label: table.value.label }, locale.lang)
  if (many.value) return formatMessage(locale.floorTablesPicked, { n: String(many.value.length) }, locale.lang)
  if (item.value) return item.value.label || floorDecorName(item.value.kind, ctx.value!.kinds.value, locale)
  if (area.value) return area.value.label || locale.floorZone
  if (wall.value) return locale.floorWall
  return ''
})
const icon = computed(() => {
  if (table.value) return 'table_restaurant'
  if (many.value) return 'select_all'
  if (item.value) return kind.value?.icon ?? 'category'
  if (area.value) return area.value.points ? 'pentagon' : 'crop_square'
  return 'timeline'
})
/** One item picked (a lock of its own); several tables have none */
const single = computed(() => table.value ?? area.value ?? wall.value ?? item.value)
const locked = computed(() => !!single.value?.locked)
function toggleLock() {
  const v = !locked.value || undefined
  if (table.value) upTable({ locked: v })
  else if (area.value) upArea({ locked: v })
  else if (wall.value) upWall({ locked: v })
  else if (item.value) upDecor({ locked: v })
}
/** Delete is the whole item, even with one of its corners picked (Delete on the plan takes that corner) */
function remove() {
  const c = ctx.value!
  const p = c.picked.value
  if (p && p.vertex !== undefined) c.picked.value = { kind: p.kind, id: p.id }
  c.removeSelected()
}
function close() {
  const c = ctx.value!
  if (c.picked.value) c.picked.value = null
  else c.selection.value = []
}

// The floating card on a phone collapses to its header, to see the plan under it; a new pick opens it again
const floating = computed(() => props.placement === 'overlay' && phone.value)
const collapsed = ref(false)
watch(() => {
  const p = picked.value
  return p ? `${p.kind}:${p.id}` : ctx.value?.selection.value.join(',')
}, () => (collapsed.value = false))
const card = computed(() => props.placement !== 'inline')

// ── Sizes, in the plan's unit when it has one (measure), else in plan units ──
const unit = computed(() => ctx.value?.measure?.value)
const shown = (v: number) => (unit.value ? Number((v / unit.value.per).toFixed(unit.value.decimals ?? 2)) : Math.round(v))
const kept = (v: number | null) => (v === null ? null : unit.value ? v * unit.value.per : v)
const sizeStep = computed(() => unit.value?.step ?? (unit.value ? 10 ** -(unit.value.decimals ?? 2) : 1))
const sizeMin = (v: number) => (unit.value ? v / unit.value.per : v)
const num = (v: unknown) => (typeof v === 'number' ? v : null)

const tableSize = computed(() => (table.value ? ctx.value!.tableSize(table.value) : { w: 0, h: 0 }))
function setTableSize(side: 'width' | 'height', v: number | null) {
  // A size sets both sides, so the other stays put; cleared, both go back to the table's own
  const s = tableSize.value
  if (side === 'width') upTable({ width: kept(v) ?? undefined, height: v === null ? undefined : s.h })
  else upTable({ height: kept(v) ?? undefined, width: v === null ? undefined : s.w })
}
const shapeOptions = computed(() => [
  { value: 'round', label: locale.floorRound },
  { value: 'square', label: locale.floorSquare },
  { value: 'rect', label: locale.floorLong },
])

// ── The angle: right angles in one tap, 15° turns beside them ──
const RIGHT = [0, 90, 180, 270]
const angleOptions = RIGHT.map((a) => ({ value: a, label: `${a}°` }))
const norm = (a: number) => ((a % 360) + 360) % 360
const rotation = computed(() => norm((table.value ?? item.value)?.rotation ?? 0))
const angleModel = computed(() => (RIGHT.includes(rotation.value) ? rotation.value : null))
function setAngle(a: number) {
  if (table.value) upTable({ rotation: a })
  else upDecor({ rotation: a })
}
const turnLeft = computed(() => formatMessage(locale.floorTurnLeft, { n: '15' }, locale.lang))
const turnRight = computed(() => formatMessage(locale.floorTurnRight, { n: '15' }, locale.lang))

// ── Zones ──
const ROLES = new Set(['primary', 'secondary', 'tertiary', 'error', 'success', 'surface'])
const swatch = (c: string) => (ROLES.has(c) ? `var(--color-${c})` : c)
const colorLabelId = `m3-floor-color-${useId()}`

const canDeleteCorner = computed(() => {
  if (vertex.value === undefined) return false
  if (wall.value) return wall.value.points.length > 2
  return !!area.value?.points && area.value.points.length > 3
})
</script>

<template>
  <section
    v-if="ctx && (hasPick || placement !== 'overlay')"
    class="m3-floor-plan-inspector @container flex flex-col text-on-surface"
    :class="[
      card && 'overflow-hidden rounded-3xl bg-surface-container-high',
      placement === 'overlay' && 'shadow-elevation-3',
      placement === 'overlay' && (phone ? 'max-h-[55%] w-full' : 'max-h-full w-80'),
      placement === 'side' && 'w-full',
    ]"
    :aria-label="hasPick ? title : locale.floorPlan"
  >
    <!-- Nothing picked -->
    <slot v-if="!hasPick" name="empty">
      <div class="flex flex-1 flex-col items-center justify-center gap-2 text-center" :class="card ? 'p-6' : 'py-2'">
        <MIcon v-if="card" name="touch_app" :size="32" class="text-on-surface-variant" />
        <p class="text-body-medium text-on-surface-variant">{{ ctx.tables.value.length ? locale.floorNothingPicked : locale.floorNothingPickedNoTables }}</p>
      </div>
    </slot>

    <template v-else>
      <!-- What it is, and its actions -->
      <!-- Narrower than 360px (a side panel, a phone) the actions take a row of their own under the title, which
           keeps the whole width instead of being cut to its first letters -->
      <header class="flex flex-wrap items-center gap-x-1" :class="card ? 'py-2 ps-4 pe-1' : 'pb-2'">
        <div class="flex min-h-10 min-w-0 flex-1 items-center @max-[22.5rem]:basis-full">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container">
            <MIcon :name="icon" :size="20" />
          </span>
          <h2 class="ms-2 min-w-0 flex-1 truncate text-title-medium">{{ title }}</h2>
        </div>
        <div class="m3-floor-inspector-actions ms-auto flex shrink-0 items-center">
        <MIconButton
          v-if="single"
          v-tooltip="locked ? locale.floorUnlock : locale.floorLock"
          icon="lock_open"
          checked-icon="lock"
          :checked="locked"
          :label="locked ? locale.floorUnlock : locale.floorLock"
          data-floor-action="lock"
          @click="toggleLock"
        />
        <MIconButton
          v-if="item && kind?.shape === 'door'"
          v-tooltip="locale.floorFlip"
          icon="flip"
          :checked="!!item.flip"
          :label="locale.floorFlip"
          data-floor-action="flip"
          @click="upDecor({ flip: !item.flip || undefined })"
        />
        <MIconButton v-if="!wall" v-tooltip="locale.floorDuplicate" icon="content_copy" :label="locale.floorDuplicate" data-floor-action="duplicate" @click="ctx.duplicate()" />
        <MIconButton v-tooltip="locale.floorDelete" icon="delete" color="error" :label="locale.floorDelete" data-floor-action="delete" @click="remove" />
        <MIconButton
          v-if="floating"
          :icon="collapsed ? 'expand_less' : 'expand_more'"
          :label="collapsed ? locale.expand : locale.collapse"
          :aria-expanded="!collapsed"
          data-floor-action="collapse"
          @click="collapsed = !collapsed"
        />
        <MIconButton v-else v-tooltip="locale.close" icon="close" :label="locale.close" data-floor-action="close" @click="close" />
        </div>
      </header>

      <div v-if="!(floating && collapsed)" class="flex min-h-0 flex-col gap-4 overflow-y-auto" :class="card ? 'px-4 pt-1 pb-4' : 'pt-1'">
        <p v-if="locked" class="flex items-center gap-2 text-body-small text-on-surface-variant">
          <MIcon name="lock" :size="16" />{{ locale.floorLockedHint }}
        </p>

        <!-- A table -->
        <template v-if="table">
          <div data-property-path="label">
            <MTextField :tonal="tonal" :label="locale.floorLabel" :model-value="table.label" @update:model-value="upTable({ label: String($event ?? '') })" />
          </div>
          <div data-property-path="seats">
            <MNumberField :tonal="tonal" localized :label="locale.floorSeatsField" :min="0" :max="40" :model-value="table.seats ?? 0" @update:model-value="upTable({ seats: num($event) ?? 0, width: undefined, height: undefined })" />
          </div>
          <div data-property-path="shape" class="flex flex-col gap-2">
            <span class="text-label-large text-on-surface-variant">{{ locale.floorShape }}</span>
            <MButtonGroup
              :model-value="table.shape ?? 'square'"
              :options="shapeOptions"
              variant="connected"
              fill
              :aria-label="locale.floorShape"
              @update:model-value="$event && upTable({ shape: $event as FloorTable['shape'], width: undefined, height: undefined })"
            />
          </div>
          <div class="flex flex-col gap-2">
            <div data-property-path="width">
              <MNumberField :tonal="tonal" localized :label="locale.floorWidth" :suffix="unit?.unit" :min="sizeMin(20)" :step="sizeStep" :model-value="shown(tableSize.w)" @update:model-value="setTableSize('width', num($event))" />
            </div>
            <div data-property-path="height">
              <MNumberField :tonal="tonal" localized :label="locale.floorHeight" :suffix="unit?.unit" :min="sizeMin(20)" :step="sizeStep" :model-value="shown(tableSize.h)" @update:model-value="setTableSize('height', num($event))" />
            </div>
          </div>
        </template>

        <!-- Decor -->
        <template v-else-if="item">
          <div data-property-path="label">
            <MTextField :tonal="tonal" :label="locale.floorLabel" :placeholder="locale.floorUnnamed" :model-value="item.label ?? ''" @update:model-value="upDecor({ label: String($event ?? '') || undefined })" />
          </div>
          <div class="flex flex-col gap-2">
            <div data-property-path="width">
              <MNumberField :tonal="tonal" localized :label="locale.floorWidth" :suffix="unit?.unit" :min="sizeMin(4)" :step="sizeStep" :model-value="shown(item.width ?? kind?.width ?? 40)" @update:model-value="upDecor({ width: kept(num($event)) ?? undefined })" />
            </div>
            <div data-property-path="height">
              <MNumberField :tonal="tonal" localized :label="locale.floorHeight" :suffix="unit?.unit" :min="sizeMin(4)" :step="sizeStep" :model-value="shown(item.height ?? kind?.height ?? 40)" @update:model-value="upDecor({ height: kept(num($event)) ?? undefined })" />
            </div>
          </div>
        </template>

        <!-- The angle, of a table or decor -->
        <div v-if="table || item" data-property-path="rotation" class="flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <span class="text-label-large text-on-surface-variant">{{ locale.floorAngle }}</span>
            <span class="text-label-large tabular-nums">{{ rotation }}°</span>
          </div>
          <div class="flex items-center gap-1">
            <MIconButton v-tooltip="turnLeft" icon="rotate_left" :label="turnLeft" data-floor-action="turn-left" @click="setAngle(norm(rotation - 15))" />
            <MButtonGroup
              class="min-w-0 flex-1"
              :model-value="angleModel"
              :options="angleOptions"
              variant="connected"
              fill
              :aria-label="locale.floorAngle"
              @update:model-value="$event !== null && setAngle($event as number)"
            />
            <MIconButton v-tooltip="turnRight" icon="rotate_right" :label="turnRight" data-floor-action="turn-right" @click="setAngle(norm(rotation + 15))" />
          </div>
        </div>
        <MButton v-if="table && merging && mergeOf" variant="tonal" icon="call_split" class="self-start" @click="ctx.split(mergeOf.id)">{{ locale.floorSplit }} · {{ mergeOf.label }}</MButton>
        <slot v-if="table" name="table" :table="table" :update="upTable" />
        <slot v-if="item" name="decor" :item="item" :kind="kind" :update="upDecor" />

        <!-- Several tables -->
        <template v-if="many">
          <MButton v-if="merging" variant="tonal" icon="join" class="self-start" @click="ctx.merge(many)">{{ locale.floorMerge }}</MButton>
          <slot name="tables" :ids="many" />
        </template>

        <!-- A zone -->
        <template v-else-if="area">
          <div data-property-path="label">
            <MTextField :tonal="tonal" :label="locale.floorLabel" :placeholder="locale.floorUnnamed" :model-value="area.label ?? ''" @update:model-value="upArea({ label: String($event ?? '') })" />
          </div>
          <div data-property-path="color" class="flex flex-col gap-2">
            <span :id="colorLabelId" class="text-label-large text-on-surface-variant">{{ locale.floorColor }}</span>
            <!-- Each swatch is a 48px button around a 36px dot -->
            <div class="flex flex-wrap gap-1" role="group" :aria-labelledby="colorLabelId">
              <button
                v-for="c in zoneColors"
                :key="c"
                type="button"
                class="flex size-12 items-center justify-center rounded-full"
                :aria-label="`${locale.floorColor} ${c}`"
                :aria-pressed="(area.color ?? 'secondary') === c"
                @click="upArea({ color: c })"
              >
                <span
                  class="size-9 rounded-full border border-outline-variant outline-offset-2"
                  :class="(area.color ?? 'secondary') === c ? 'outline-2 outline-primary' : 'outline-2 outline-transparent'"
                  :style="{ background: swatch(c) }"
                />
              </button>
            </div>
          </div>
          <!-- A zone of any shape is sized by its corners -->
          <div v-if="!area.points" class="flex flex-col gap-2">
            <div data-property-path="width">
              <MNumberField :tonal="tonal" localized :label="locale.floorWidth" :suffix="unit?.unit" :min="sizeMin(10)" :step="sizeStep" :model-value="shown(area.width)" @update:model-value="upArea({ width: kept(num($event)) ?? area.width })" />
            </div>
            <div data-property-path="height">
              <MNumberField :tonal="tonal" localized :label="locale.floorHeight" :suffix="unit?.unit" :min="sizeMin(10)" :step="sizeStep" :model-value="shown(area.height)" @update:model-value="upArea({ height: kept(num($event)) ?? area.height })" />
            </div>
          </div>
          <p v-else class="text-body-small text-on-surface-variant">{{ locale.floorShapeHint }}</p>
          <slot name="area" :area="area" :update="upArea" />
        </template>

        <!-- A wall -->
        <template v-else-if="wall">
          <div data-property-path="thickness">
            <MSlider :model-value="wall.thickness ?? 8" :min="2" :max="30" :step="1" :label="locale.floorThickness" show-value @update:model-value="upWall({ thickness: $event as number })" />
          </div>
          <p class="text-body-small text-on-surface-variant">{{ locale.floorWallHint }}</p>
          <slot name="wall" :wall="wall" :update="upWall" />
        </template>

        <MButton v-if="canDeleteCorner" variant="tonal" icon="remove" class="self-start" @click="ctx.removeSelected()">{{ locale.floorDeleteCorner }}</MButton>
      </div>
    </template>
  </section>
</template>
