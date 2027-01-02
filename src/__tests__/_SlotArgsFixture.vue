<script setup lang="ts">
// Compiled templates, as an app writes them: what the content shows comes from a parent slot's arguments, which are
// plain values, not refs. Render functions reading a ref inside the slot hide the bugs these catch (Vue tracks the ref)
import { defineComponent, type Component } from 'vue'
import MRouteTransition from '../components/MRouteTransition.vue'
import MMenu from '../components/MMenu.vue'
import MContextMenu from '../components/MContextMenu.vue'
import MMenuDivider from '../components/MMenuDivider.vue'
import MMenuItem from '../components/MMenuItem.vue'

const props = defineProps<{ what: 'route' | 'menu' | 'context' | 'submenu'; view?: Component; path: string }>()
const emit = defineEmits<{ start: [string]; end: [string] }>()

// RouterView in miniature: it hands the route to its slot as arguments
const RouterView = defineComponent({
  props: { view: { type: Object }, path: { type: String, required: true } },
  setup(p, { slots }) {
    return () => slots.default?.({ Component: p.view, route: { path: p.path } })
  },
})
</script>

<template>
  <RouterView v-slot="{ Component, route }" :view="props.view" :path="props.path">
    <MRouteTransition v-if="what === 'route'" @start="emit('start', $event)" @end="emit('end', $event)">
      <component :is="Component" :key="route.path" />
    </MRouteTransition>
    <MMenu v-else-if="what === 'menu'" variant="expressive">
      <template #trigger><button id="trigger">open</button></template>
      <MMenuItem>{{ route.path }}</MMenuItem>
      <MMenuDivider gap />
      <MMenuItem>last</MMenuItem>
    </MMenu>
    <MContextMenu v-else-if="what === 'context'" variant="expressive">
      <template #trigger><button id="trigger">area</button></template>
      <MMenuItem>{{ route.path }}</MMenuItem>
      <MMenuDivider gap />
      <MMenuItem>last</MMenuItem>
    </MContextMenu>
    <MMenu v-else variant="expressive">
      <template #trigger><button id="trigger">open</button></template>
      <MMenuItem id="parent">
        More
        <template #children>
          <MMenuItem>{{ route.path }}</MMenuItem>
          <MMenuDivider gap />
          <MMenuItem>last</MMenuItem>
        </template>
      </MMenuItem>
    </MMenu>
  </RouterView>
</template>
