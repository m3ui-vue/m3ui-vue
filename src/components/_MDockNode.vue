<script setup lang="ts">
// Internal: one node of MDockLayout's tree, recursive. A split is an MSplitter with a node on each side; a group is an
// MEditorTabs row over its panels (kept mounted, the inactive ones hidden, so their state survives switching tabs).
import { computed, inject } from 'vue'
import MSplitter from './MSplitter.vue'
import MEditorTabs from './MEditorTabs.vue'
import MIconButton from './MIconButton.vue'
import type { EditorTab } from './MEditorTabs.vue'
import type { DockNode } from '../composables/dockLayout'
import { DOCK_CONTEXT, type DockContext } from './_dockContext'

defineOptions({ name: 'MDockNode' })

const props = defineProps<{ node: DockNode; path: number[] }>()
const ctx = inject(DOCK_CONTEXT) as DockContext

const tabs = computed<EditorTab[]>(() => {
  if (props.node.type !== 'group') return []
  return props.node.panels.map((id) => ctx.tabOf(id))
})
const groupId = computed(() => (props.node.type === 'group' ? props.node.id : ''))
// Double-clicking the empty part of the tab row maximizes the group (or restores it)
function onStripDblclick(e: MouseEvent) {
  if (!(e.target as Element).closest('[data-editor-tab], button')) ctx.toggleMaximize(groupId.value)
}
const active = computed(() => (props.node.type === 'group' ? props.node.active ?? props.node.panels[0] : undefined))
</script>

<template>
  <MSplitter
    v-if="node.type === 'split'"
    :direction="node.direction"
    :model-value="node.ratio ?? 50"
    :min="ctx.minRatio()"
    :max="100 - ctx.minRatio()"
    @update:model-value="ctx.setRatio(path, $event)"
  >
    <template #first>
      <MDockNode :node="node.children[0]" :path="[...path, 0]" />
    </template>
    <template #second>
      <MDockNode :node="node.children[1]" :path="[...path, 1]" />
    </template>
  </MSplitter>
  <div
    v-else
    class="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-surface"
    :data-dock-group="node.id"
  >
    <MEditorTabs
      :tabs="tabs"
      :model-value="active"
      :reorderable="ctx.reorderable()"
      :detachable="ctx.reorderable()"
      :menu="false"
      :tab-actions="(tab) => ctx.tabActions(groupId, String(tab.id))"
      class="shrink-0"
      @update:model-value="ctx.activate(groupId, String($event))"
      @update:tabs="ctx.reorderGroup(groupId, $event)"
      @close="ctx.close(String($event.id))"
      @tab-drag-out="ctx.startDrag(groupId, $event)"
      @dblclick="onStripDblclick"
    >
      <template #actions>
        <MIconButton
          :icon="ctx.maximized() === groupId ? 'close_fullscreen' : 'open_in_full'"
          size="xs"
          :label="ctx.maximized() === groupId ? ctx.locale.dockRestore : ctx.locale.dockMaximize"
          data-dock-maximize
          @click="ctx.toggleMaximize(groupId)"
        />
      </template>
    </MEditorTabs>
    <div class="relative min-h-0 flex-1 overflow-hidden">
      <div
        v-for="id in node.panels"
        v-show="id === active"
        :key="id"
        class="absolute inset-0 overflow-auto"
        role="tabpanel"
        :data-dock-panel="id"
      >
        <component :is="ctx.renderPanel(id)" />
      </div>
    </div>
  </div>
</template>
