<script setup lang="ts">
// The tables' `list` compact layout (see _tableCompact.ts): each row an M3 list item, its top columns as headline,
// supporting and trailing text, and a tap that shows every field in a bottom sheet (with the row's actions).
import { computed, ref, type FunctionalComponent, type VNodeChild } from 'vue'
import MList from './MList.vue'
import MListItem from './MListItem.vue'
import MCheckbox from './MCheckbox.vue'
import MBottomSheet from './MBottomSheet.vue'
import MTableDetails from './_MTableDetails.vue'
import { priorityColumns } from '../composables/_tableCompact'
import { isExpressiveTable, type TableVariant } from '../composables/_tableStyle'

type Row = Record<string, any>
type Col = { key: string; label: string; priority?: number }

const props = defineProps<{
  rows: Row[]
  columns: readonly Col[]
  rowId: (row: Row) => string | number
  renderCell: (row: Row, col: any) => VNodeChild
  selectable?: boolean
  isSelected?: (row: Row) => boolean
  selectOnRowClick?: boolean
  loading?: boolean
  skeletonCount?: number
  /** A tap shows the row's fields in a bottom sheet */
  detail?: boolean
  /** The row-actions slot is in use: they go in the sheet's actions */
  hasActions?: boolean
  /** The table's look: expressive variants draw a segmented list */
  variant?: TableVariant
}>()
const expressive = computed(() => isExpressiveTable(props.variant))
function itemClass(row: Row) {
  const sel = props.selectable && !!props.isSelected?.(row)
  // Standard: the old tint. Contained: surface tiles in the surface-container frame (unless selected)
  if (!expressive.value) return sel ? 'bg-primary/6' : undefined
  return props.variant === 'expressive-contained' && !sel ? 'bg-surface!' : undefined
}
const emit = defineEmits<{ toggle: [row: Row]; rowClick: [row: Row] }>()

const RenderNode: FunctionalComponent<{ node: VNodeChild }> = (p) => p.node as ReturnType<FunctionalComponent>

const top = computed(() => priorityColumns(props.columns, 3))
const headline = computed(() => top.value[0])
const supporting = computed(() => top.value[1])
const trailing = computed(() => top.value[2])

const sheetOpen = ref(false)
const sheetRow = ref<Row | null>(null)
const sheetTitle = computed(() => {
  const col = headline.value
  const v = sheetRow.value && col ? sheetRow.value[col.key] : undefined
  return v == null || typeof v === 'object' ? undefined : String(v)
})

function onClick(row: Row) {
  if (props.selectable && props.selectOnRowClick) {
    emit('toggle', row)
    return
  }
  emit('rowClick', row)
  if (props.detail) {
    sheetRow.value = row
    sheetOpen.value = true
  }
}
</script>

<template>
  <div>
    <!-- Loading: list-shaped skeleton rows -->
    <div v-if="loading" aria-hidden="true">
      <div v-for="i in skeletonCount ?? 5" :key="i" class="flex min-h-[72px] items-center gap-4 border-t border-outline-variant px-4 py-3 first:border-t-0">
        <div v-if="selectable" class="size-5 shrink-0 animate-pulse rounded bg-on-surface/10" />
        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <div class="h-4 w-3/5 animate-pulse rounded-full bg-on-surface/10" />
          <div v-if="supporting" class="h-3 w-2/5 animate-pulse rounded-full bg-on-surface/10" />
        </div>
      </div>
    </div>

    <slot v-else-if="rows.length === 0" name="empty" />

    <MList v-else :dividers="!expressive" :segmented="expressive" :flush="expressive" :lines="supporting ? 2 : 1" :class="!expressive && 'py-0!'">
      <MListItem
        v-for="row in rows"
        :key="rowId(row)"
        :active="expressive && selectable && !!isSelected?.(row)"
        :class="itemClass(row)"
        @click="onClick(row)"
      >
        <template v-if="selectable" #leading>
          <span class="flex shrink-0" @click.stop>
            <MCheckbox :model-value="!!isSelected?.(row)" @update:model-value="emit('toggle', row)" />
          </span>
        </template>
        <p class="truncate text-body-large" :class="!expressive && 'text-on-surface'">
          <RenderNode v-if="headline" :node="renderCell(row, headline)" />
        </p>
        <div v-if="supporting" class="truncate text-body-medium" :class="expressive ? 'opacity-80' : 'text-on-surface-variant'">
          <RenderNode :node="renderCell(row, supporting)" />
        </div>
        <template v-if="trailing" #trailing>
          <span class="shrink-0 text-label-small" :class="expressive ? 'opacity-80' : 'text-on-surface-variant'">
            <RenderNode :node="renderCell(row, trailing)" />
          </span>
        </template>
      </MListItem>
    </MList>

    <MBottomSheet v-if="detail" v-model="sheetOpen" :title="sheetTitle" :partial="false">
      <MTableDetails v-if="sheetRow" :row="sheetRow" :columns="columns" :render-cell="renderCell" class="pb-6">
        <slot v-if="$slots.expand" name="expand" :row="sheetRow" />
      </MTableDetails>
      <template v-if="hasActions && sheetRow" #actions>
        <div class="flex flex-wrap items-center justify-end gap-2">
          <slot name="actions" :row="sheetRow" />
        </div>
      </template>
    </MBottomSheet>
  </div>
</template>
