<script setup lang="ts">
/*
 * Internal (not exported): one MNavigationRail destination, shared by the inline rail and its modal panel.
 *
 * A port of Compose's `WideNavigationRailItem` (NavigationItem.kt, `AnimatedNavigationItem` +
 * `placeAnimatedLabelAndIcon`): the item has no state of its own for the rail's collapse/expand. Its geometry is
 * CSS driven by custom properties the rail writes once per frame on its own element (see MNavigationRail's
 * `writeRail`): `--rp` is Compose's `iconPositionProgress` (0 icon on top, 1 icon at the start), `--rta`/`--rsa` the
 * two labels' alphas, `--rh`/`--rail-*` the per-variant metrics. Between them the indicator grows from 56×32 to
 * icon + 8dp + label wide and 56dp tall, the icon re-centers in it, and the label leaves from under the icon and
 * comes back beside it, swapping at progress 0.5 where both are transparent (`alpha = 4 (p − 0.5)²`).
 *
 * Selection (`animateIndicatorProgressAsState`, DefaultSpatial): the indicator fades in and grows from its start
 * edge, played as a Web Animation of a rounded clip so the pill's ends stay round while it grows.
 */
import { computed, onUnmounted, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import MBadge from './MBadge.vue'
import { useItemLink, type ItemLink } from '../composables/_useItemLink'
import { sampleSpring, sampleAt, playSamples, prefersReducedMotion } from '../composables/_springAnimation'
import { DEFAULT_SPATIAL } from '../composables/_useSpring'
import { isRtl } from '../composables/_rtl'
import { navIcon } from '../composables/_navIcon'
import { vRipple } from '../directives/vRipple'

const props = defineProps<{
  item: {
    value: string | number
    label: string
    icon: string
    selectedIcon?: string
    fillSelected?: boolean
    badge?: number
    badgeDot?: boolean
    disabled?: boolean
    to?: ItemLink
  }
  selected: boolean
  /** The label's natural width in px (measured by the rail), for the expanded indicator */
  labelWidth: number
  /** Cap on the label's width, in px; longer labels end in an ellipsis */
  labelMax: number
  /** Draw the selected item's `icon` filled (the rail's `fillSelected`; the item's own one wins) */
  fillSelected?: boolean
}>()

const emit = defineEmits<{ select: [] }>()

const itemLink = useItemLink()
const icon = computed(() => navIcon(props.item, props.selected, props.fillSelected))
const indicator = ref<HTMLElement>()
// Compose (NavigationItem.kt): the whole item is selectable, but only the indicator pill shows the ripple
const indicatorBox = ref<HTMLElement>()

// Selection progress: 1 selected, 0 not. Only the animation reads it; the resting state is the class binding below
let anim: Animation | null = null
let samples: number[] = []
let progress = props.selected ? 1 : 0

function clip(s: number, rtl: boolean) {
  const cut = `${Math.max(0, 1 - s) * 100}%`
  return `inset(0 ${rtl ? 0 : cut} 0 ${rtl ? cut : 0} round 9999px)`
}

watch(() => props.selected, (sel) => {
  const to = sel ? 1 : 0
  const from = anim ? sampleAt(samples, anim.currentTime) : progress
  anim?.cancel()
  anim = null
  progress = to
  const el = indicator.value
  if (!el || prefersReducedMotion()) return
  const rtl = isRtl(el)
  samples = sampleSpring(from, to, 0, DEFAULT_SPATIAL, 0.002)
  anim = playSamples(el, samples, (s) => ({ clipPath: clip(s, rtl), opacity: String(Math.min(1, Math.max(0, s))) }))
  if (anim) anim.onfinish = () => { anim = null }
})
onUnmounted(() => anim?.cancel())

function onClick() {
  if (!props.item.disabled) emit('select')
}
</script>

<template>
  <component
    :is="itemLink(item).tag"
    v-bind="itemLink(item).attrs"
    v-ripple="{ disabled: item.disabled, layer: () => indicatorBox, color: 'var(--color-on-secondary-container)' }"
    class="m3-rail-item group relative block w-full shrink-0 cursor-pointer focus-visible:outline-none"
    :class="item.disabled ? 'cursor-not-allowed opacity-[0.38]' : ''"
    :style="{ '--lw': `${Math.min(labelWidth, labelMax)}px` }"
    @click="onClick"
  >
    <!-- The indicator: the selection pill and, over it, the state layer and the keyboard focus ring -->
    <span
      ref="indicatorBox"
      class="m3-rail-ind pointer-events-none group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-secondary group-focus-visible:outline-solid"
    >
      <span
        ref="indicator"
        data-rail-indicator
        class="absolute inset-0 rounded-full bg-secondary-container"
        :class="selected ? 'opacity-100' : 'opacity-0'"
      />
      <span
        v-if="!item.disabled"
        class="absolute inset-0 rounded-full bg-on-secondary-container opacity-0 group-hover:opacity-8 group-focus-visible:opacity-10 group-active:opacity-10"
      />
    </span>

    <span class="m3-rail-icon pointer-events-none" :class="selected ? 'text-on-secondary-container' : 'text-on-surface-variant'">
      <MBadge v-if="item.badge != null" :count="item.badge">
        <MIcon v-bind="icon" :size="24" />
      </MBadge>
      <MBadge v-else-if="item.badgeDot" dot>
        <MIcon v-bind="icon" :size="24" />
      </MBadge>
      <MIcon v-else v-bind="icon" :size="24" />
    </span>

    <!-- Label under the icon (collapsed): LabelMedium, selected in secondary (ItemActiveLabelText) -->
    <span
      aria-hidden="true"
      class="m3-rail-tlabel pointer-events-none truncate text-center text-label-medium font-medium"
      :class="selected ? 'text-secondary' : 'text-on-surface-variant'"
    >{{ item.label }}</span>

    <!-- Label beside the icon (expanded): LabelLarge, selected in on-secondary-container
         (WideNavigationRailItemDefaults' selectedTextColorStartIconPosition = ItemActiveIcon) -->
    <span
      :data-rail-label="String(item.value)"
      class="m3-rail-slabel pointer-events-none overflow-hidden text-ellipsis whitespace-nowrap text-start text-label-large font-medium"
      :class="selected ? 'text-on-secondary-container' : 'text-on-surface-variant'"
      :style="{ maxWidth: `${labelMax}px` }"
    >{{ item.label }}</span>
  </component>
</template>

<style>
/* Geometry from the rail's custom properties (see the top of <script>) */
.m3-rail-item {
  height: var(--rh);
}
.m3-rail-ind {
  position: absolute;
  inset-inline-start: var(--rail-ix);
  top: var(--rail-it);
  height: calc(32px + 24px * var(--rp));
  width: calc(56px + var(--rp) * (8px + var(--lw, 0px)));
  border-radius: 9999px;
}
.m3-rail-icon {
  position: absolute;
  display: flex;
  inset-inline-start: calc(var(--rail-ix) + 16px);
  top: calc(var(--rail-it) + 4px + 12px * var(--rp));
}
.m3-rail-tlabel {
  position: absolute;
  inset-inline-start: calc(var(--rail-ix) + 28px - var(--rail-tlw) / 2);
  width: var(--rail-tlw);
  top: calc(var(--rail-it) + 36px + 24px * var(--rp));
  opacity: var(--rta);
}
.m3-rail-slabel {
  position: absolute;
  inset-inline-start: calc(var(--rail-ix) + var(--rp) * (28px + 20px * var(--rp)));
  top: calc(var(--rail-it) + 6px + 12px * var(--rp));
  opacity: var(--rsa);
}
</style>
