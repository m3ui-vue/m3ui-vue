<script setup lang="ts">
// A row's fields as label / value pairs, for the tables' compact layouts (see _tableCompact.ts). `collapsible` makes
// it expand and collapse in place with `open` (the grid-rows trick, M3's emphasized curve); else it's always shown.
import type { FunctionalComponent, VNodeChild } from 'vue'

defineProps<{
  row: Record<string, any>
  columns: readonly { key: string; label: string }[]
  /** Draws a cell the way the table does (its cell slot, render function or raw value) */
  renderCell: (row: Record<string, any>, col: any) => VNodeChild
  /** Expands and collapses in place with `open`; without it, it's always shown */
  collapsible?: boolean
  open?: boolean
}>()

const RenderNode: FunctionalComponent<{ node: VNodeChild }> = (p) => p.node as ReturnType<FunctionalComponent>
</script>

<template>
  <div :class="collapsible ? ['m3-table-details', open && 'm3-table-details-open'] : undefined">
    <div :class="collapsible ? 'min-h-0 overflow-hidden' : undefined" :inert="(collapsible && !open) || undefined">
      <div v-if="columns.length || $slots.default" class="flex flex-col gap-4" :class="collapsible ? 'px-4 pb-4 pt-1' : undefined">
        <dl v-if="columns.length" class="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-4 gap-y-3">
          <div v-for="col in columns" :key="col.key" class="min-w-0">
            <dt class="text-label-medium text-on-surface-variant">{{ col.label }}</dt>
            <dd class="mt-0.5 break-words text-body-medium text-on-surface">
              <RenderNode :node="renderCell(row, col)" />
            </dd>
          </div>
        </dl>
        <slot />
      </div>
    </div>
  </div>
</template>

<style>
.m3-table-details {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 300ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-table-details-open {
  grid-template-rows: 1fr;
}
</style>
