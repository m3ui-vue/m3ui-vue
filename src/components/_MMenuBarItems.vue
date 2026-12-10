<script setup lang="ts">
// MMenuBar's items (private: not exported): the shared data renderer
import { renderMenuItems, type MenuItemData } from '../composables/_menuItemData'
import { RenderNodes } from '../composables/_menuGroups'

defineOptions({ name: 'MMenuBarItems' })
const props = defineProps<{ items: MenuItemData[] }>()
const emit = defineEmits<{ select: [item: MenuItemData] }>()
const nodes = () => renderMenuItems(props.items, (item) => emit('select', item))
</script>

<template>
  <RenderNodes :nodes="nodes" />
</template>
