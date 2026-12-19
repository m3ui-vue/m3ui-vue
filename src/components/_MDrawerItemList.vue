<script lang="ts">
import { defineComponent, inject, type PropType, type Ref } from 'vue'
import type { DrawerItem } from './MNavigationDrawer.vue'
import MIcon from './MIcon.vue'
import { vTooltip } from '../directives/vTooltip'
import { vStateLayer } from '../directives/vStateLayer'
import { vRipple } from '../directives/vRipple'
import { useItemLink } from '../composables/_useItemLink'
import type { TooltipPlacement } from '../composables/_tooltipTrigger'
import { navIcon } from '../composables/_navIcon'
import { shouldReduceMotion } from '../composables/motion'

export default defineComponent({
  name: 'MDrawerItemList',
  components: { MIcon },
  directives: { tooltip: vTooltip, stateLayer: vStateLayer, ripple: vRipple },
  props: {
    items: { type: Array as PropType<DrawerItem[]>, required: true },
    selected: { type: [String, Number] as PropType<string | number>, default: undefined },
    depth: { type: Number, default: 0 },
  },
  setup() {
    const openItems = inject<Record<string | number, boolean>>('nd-open-items')!
    const toggleItem = inject<(item: DrawerItem) => void>('nd-toggle-item')!
    const selectItem = inject<(item: DrawerItem) => void>('nd-select-item')!
    const collapsed = inject<Ref<boolean>>('nd-collapsed')!
    const rail = inject<Ref<boolean>>('nd-rail')!
    const collapsedLabels = inject<Ref<boolean>>('nd-collapsed-labels')!
    const tooltipPlacement = inject<Ref<TooltipPlacement>>('nd-tooltip-placement')!
    const fillSelected = inject<Ref<boolean>>('nd-fill-selected')!
    const itemLink = useItemLink()
    return { openItems, toggleItem, selectItem, collapsed, rail, collapsedLabels, tooltipPlacement, fillSelected, itemLink }
  },
  methods: {
    // Rail look: the ripple stays in the 56x32 pill, like the state layer (Compose's rail items)
    railPill(host: HTMLElement) {
      return host.querySelector<HTMLElement>(':scope > [data-nd-pill]')
    },
    iconOf(item: DrawerItem) {
      return navIcon(item, item.value === this.selected, this.fillSelected)
    },
    onClick(item: DrawerItem) {
      if (item.children?.length) this.toggleItem(item)
      this.selectItem(item)
    },
    itemStyle(item: DrawerItem): Record<string, string> {
      // Only a drawer that can become a rail transitions each item; otherwise the padding follows the drawer's
      // --nd-open (one transition for all the items)
      const transition = this.collapsedLabels ? 'padding 300ms cubic-bezier(0.2, 0, 0, 1)' : 'none'
      if (this.rail) {
        // Same 56px rail item as the top level: icon centered in the 56×32 pill, label below at 40px
        const side = `${(56 - this.iSize(item)) / 2}px`
        const top = (32 - this.iSize(item)) / 2 + 4
        return { paddingLeft: side, paddingRight: side, paddingTop: `${top}px`, paddingBottom: `${56 - top - this.iSize(item)}px`, transition }
      }
      const pad = (48 - this.iSize(item)) / 2
      if (this.collapsedLabels) {
        if (this.collapsed) return { paddingLeft: `${pad}px`, paddingRight: `${pad}px`, transition }
        return { paddingLeft: `${this.depth * 1.25 + 3}rem`, paddingRight: '0.75rem', transition }
      }
      const start = (this.depth * 1.25 + 3) * 16
      return {
        paddingLeft: `calc(${pad}px + ${start - pad}px * var(--nd-open))`,
        paddingRight: `calc(${pad}px + ${12 - pad}px * var(--nd-open))`,
        transition,
      }
    },
    iSize(item: DrawerItem): number {
      return item.iconSize ?? 20
    },
    lClass(item: DrawerItem): string {
      return item.labelClass ?? 'text-label-medium'
    },
    onEnter(el: Element, done: () => void) {
      if (shouldReduceMotion()) return done()
      const e = el as HTMLElement
      e.style.overflow = 'hidden'
      const h = e.scrollHeight
      e.animate(
        [{ height: '0px' }, { height: h + 'px' }],
        { duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      ).onfinish = () => { e.style.overflow = ''; done() }
    },
    onLeave(el: Element, done: () => void) {
      if (shouldReduceMotion()) return done()
      const e = el as HTMLElement
      e.style.overflow = 'hidden'
      const h = e.scrollHeight
      e.animate(
        [{ height: h + 'px' }, { height: '0px' }],
        { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
      ).onfinish = done
    },
  },
})
</script>

<template>
  <template v-for="item in items" :key="item.value">
    <component
      :is="itemLink(item).tag"
      v-bind="itemLink(item).attrs"
      v-state-layer="!rail"
      v-ripple="{ disabled: item.disabled, layer: rail ? railPill : undefined }"
      :aria-current="item.value === selected ? 'page' : undefined"
      v-tooltip="{ text: item.label, disabled: !collapsed || rail, placement: tooltipPlacement }"
      class="relative flex w-full shrink-0 items-center gap-2.5 overflow-hidden whitespace-nowrap text-start transition-colors focus-visible:outline-none"
      :class="[
        rail ? '' : ['rounded-full', item.py ?? 'py-1.5'],
        item.disabled
          ? 'cursor-not-allowed opacity-[0.38]'
          : item.value === selected
            ? rail ? 'text-on-secondary-container' : 'bg-secondary-container text-on-secondary-container'
            : rail ? 'group cursor-pointer text-on-surface-variant' : 'cursor-pointer text-on-surface-variant',
      ]"
      :style="itemStyle(item)"
      @click="onClick(item)"
    >
      <span
        v-if="rail"
        aria-hidden="true"
        data-nd-pill
        class="pointer-events-none absolute start-0 top-1 h-8 w-14 rounded-full transition-colors"
        :class="item.value === selected && !item.disabled ? 'bg-secondary-container' : 'group-hover:bg-on-surface/8'"
      />
      <MIcon v-if="item.icon" v-bind="iconOf(item)" :size="iSize(item)" class="relative shrink-0" />
      <span class="nd-label min-w-0 flex-1" :class="lClass(item)">{{ item.label }}</span>
      <MIcon
        v-if="item.children?.length"
        :name="openItems[item.value] ? 'expand_less' : 'expand_more'"
        :size="16"
        class="nd-label shrink-0 text-on-surface-variant"
      />
      <span
        v-if="collapsedLabels"
        class="nd-rail-label pointer-events-none absolute start-0 top-10 w-14 truncate text-center text-label-medium font-medium"
        :class="item.value === selected ? 'text-secondary' : 'text-on-surface-variant'"
      >{{ item.label }}</span>
    </component>

    <Transition :css="false" @enter="onEnter" @leave="onLeave">
      <div v-if="item.children?.length && openItems[item.value]">
        <MDrawerItemList
          :items="item.children"
          :selected="selected"
          :depth="depth + 1"
        />
      </div>
    </Transition>
  </template>
</template>
