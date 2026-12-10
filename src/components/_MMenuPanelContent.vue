<script setup lang="ts">
/*
 * Internal: what goes inside the scroll box of an MMenu / MContextMenu panel: the pushed submenu level (a back row
 * and its items) or the root level, as expressive group boxes or the plain items. The `#default` slot is the root
 * level's own content (the `items` or the menu's slot) when it isn't split into groups.
 */
import type { VNode } from 'vue'
import MIcon from './MIcon.vue'
import MMenuGroupBox from './_MMenuGroupBox.vue'
import { RenderNodes } from '../composables/_menuGroups'
import type { MenuNavEntry } from '../composables/_useMenuNav'

defineProps<{
  /** The pushed level on screen, if any */
  current?: MenuNavEntry
  /** How many levels are pushed */
  depth: number
  pop: () => void
  slideEnter: (el: Element, done: () => void) => void
  slideLeave: (el: Element, done: () => void) => void
  /** The expressive group boxes, when the root level is split into several */
  groups: VNode[][] | null
  grouped: boolean
  /** The panel's background class */
  bg: string
  color: 'standard' | 'vibrant'
}>()
</script>

<template>
  <Transition :css="false" @enter="slideEnter" @leave="slideLeave">
    <div v-if="current" :key="depth" :data-menu-level="depth">
      <!-- Back: a header row in the menu's own item metrics, labelled like an M3 menu group, then a divider -->
      <button
        type="button"
        role="menuitem"
        class="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-start text-label-large font-medium outline-none transition-colors focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3"
        :class="color === 'vibrant' ? 'text-on-tertiary-container hover:bg-on-tertiary-container/8' : 'text-on-surface-variant hover:bg-on-surface/8'"
        @click="pop"
      >
        <MIcon name="arrow_back" :size="24" class="shrink-0" />
        <span class="flex-1 truncate"><RenderNodes :nodes="() => current?.header?.()" /></span>
      </button>
      <hr class="my-1 border-outline-variant" />
      <RenderNodes :nodes="() => current?.content?.()" />
    </div>
    <div v-else key="root">
      <!-- Compose's grouped menu: the groups 2dp apart (MenuDefaults.GroupSpacing), with 4dp around them for their shadows -->
      <div v-if="grouped" class="flex flex-col gap-0.5 p-1">
        <MMenuGroupBox v-for="(group, i) in groups" :key="i" :index="i" :count="groups!.length" :bg="bg">
          <RenderNodes :nodes="() => group" />
        </MMenuGroupBox>
      </div>
      <slot v-else />
    </div>
  </Transition>
</template>
