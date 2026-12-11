<script setup lang="ts">
/*
 * Internal: one destination of MNavigationBar (Compose's NavigationBarItem, NavigationBar.kt) or
 * MShortNavigationBar (ShortNavigationBarItem → NavigationItem, NavigationItem.kt). Both share the same anatomy:
 * the whole item is the touch target (Role.Tab, selectable), but the press ripple, hover/focus state layer and
 * focus ring live in the indicator-sized pill (Compose re-maps the item's interactions into the pill), and the
 * selected indicator grows out of the pill's center (its width × progress) while fading in (alpha × progress).
 *
 * The progress is a spring, not a tween (NavigationBar.kt: size FastSpatial, alpha DefaultEffects;
 * NavigationItem.kt's animateIndicatorProgressAsState: DefaultSpatial for both), run by useSpring and written
 * to the DOM imperatively. The classes on the animated elements only give the server-rendered / first frame its
 * settled look: the inline writes override them once mounted.
 */
import { computed, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import MBadge from './MBadge.vue'
import { vRipple } from '../directives/vRipple'
import { useItemLink, type ItemLink } from '../composables/_useItemLink'
import { useSpring, FAST_SPATIAL, DEFAULT_EFFECTS, DEFAULT_SPATIAL } from '../composables/_useSpring'
import { navIcon } from '../composables/_navIcon'

export interface NavBarItemBase {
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

const props = withDefaults(defineProps<{
  item: NavBarItemBase
  selected: boolean
  /** 'bar': the classic 80dp NavigationBarItem; 'short': ShortNavigationBarItem */
  variant: 'bar' | 'short'
  iconPosition?: 'top' | 'start'
  /** 'bar' only: false shows the label on the selected item alone, the icon sliding up to make room for it */
  alwaysShowLabel?: boolean
  /** Draw the selected item's `icon` filled (the bar's `fillSelected`; the item's own one wins) */
  fillSelected?: boolean
}>(), { iconPosition: 'top', alwaysShowLabel: true })

defineEmits<{ select: [] }>()

const itemLink = useItemLink()
const link = computed(() => itemLink(props.item))
// aria-current only when selected: an explicit undefined would also override RouterLink's own value
const currentAttrs = computed(() => props.selected ? { 'aria-current': 'page' } : {})

const top = computed(() => props.iconPosition === 'top')
const hidesLabel = computed(() => props.variant === 'bar' && !props.alwaysShowLabel)
const icon = computed(() => navIcon(props.item, props.selected, props.fillSelected))

// NavigationBarItemDefaults / ShortNavigationBarItemDefaults.colors(): disabled icon and label are the unselected
// color at DisabledAlpha (0.38) whether or not the item is selected; the indicator keeps its color
const DISABLED = 'text-on-surface-variant/38'
const iconColor = computed(() => {
  if (props.item.disabled) return DISABLED
  return props.selected ? 'text-on-secondary-container' : 'text-on-surface-variant'
})
// The top label has its own selected color (ItemActiveLabelTextColor = Secondary); beside the icon, in the
// start position, it shares the icon's (ShortNavigationBarItemDefaults.colors())
const labelColor = computed(() => {
  if (props.item.disabled) return DISABLED
  return props.selected ? 'text-secondary' : 'text-on-surface-variant'
})

const pillEl = ref<HTMLElement>()
const stateEl = ref<HTMLElement>()
const indicatorEl = ref<HTMLElement>()
const labelEl = ref<HTMLElement>()

// Unselected with a hidden label, the icon sits centered in the 80dp item: 12dp below its selected place
// (placeLabelAndIcon: (80 - 24) / 2 - 16, where 16 = (80 - (24 + 4 + 4 + 16)) / 2)
const ICON_TRAVEL = 12
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const progress = () => [props.selected ? 1 : 0]

const size = useSpring(progress, ([p]) => {
  const v = Math.max(0, p!)
  if (indicatorEl.value) indicatorEl.value.style.width = `${v * 100}%`
  const shift = hidesLabel.value ? `0 ${ICON_TRAVEL * (1 - v)}px` : ''
  if (pillEl.value) pillEl.value.style.translate = shift
  if (labelEl.value && top.value) labelEl.value.style.translate = shift
}, props.variant === 'bar' ? FAST_SPATIAL : DEFAULT_SPATIAL)

const alpha = useSpring(progress, ([a]) => {
  if (indicatorEl.value) indicatorEl.value.style.opacity = String(clamp01(a!))
  if (labelEl.value && top.value) labelEl.value.style.opacity = hidesLabel.value ? String(clamp01(a!)) : ''
}, props.variant === 'bar' ? DEFAULT_EFFECTS : DEFAULT_SPATIAL)

watch([hidesLabel, top], () => { size.snap(); alpha.snap() }, { flush: 'post' })
</script>

<template>
  <component
    :is="link.tag"
    v-bind="{ ...link.attrs, ...currentAttrs }"
    v-ripple="{ disabled: item.disabled, layer: () => stateEl }"
    class="group flex min-w-0 flex-1 items-center justify-center self-stretch focus-visible:outline-none"
    :class="[
      top ? 'flex-col gap-1' : 'flex-row',
      top && variant === 'bar' && 'pb-1',
      item.disabled ? 'cursor-not-allowed' : 'cursor-pointer',
    ]"
    @click="!item.disabled && $emit('select')"
  >
    <!-- The pill: indicator-sized box for the ripple, state layer and focus ring (56x32dp on top, 40dp tall and
         hugging icon + label beside it) -->
    <span
      ref="pillEl"
      class="relative inline-flex shrink-0 items-center justify-center rounded-full group-focus-visible:outline-3 group-focus-visible:outline-offset-2 group-focus-visible:outline-secondary"
      :class="[
        top ? 'h-8 w-14' : 'h-10 gap-1 px-4',
        hidesLabel && !selected && 'translate-y-3',
      ]"
    >
      <span
        ref="indicatorEl"
        aria-hidden="true"
        data-nav-indicator
        class="absolute inset-y-0 left-1/2 -translate-x-1/2 rounded-full bg-secondary-container"
        :class="selected ? 'w-full' : 'w-0 opacity-0'"
      />
      <span ref="stateEl" aria-hidden="true" data-m3-inset-ring="group" class="absolute inset-0 rounded-full text-on-surface">
        <span
          v-if="!item.disabled"
          data-nav-state-layer
          class="absolute inset-0 rounded-[inherit] bg-current opacity-0 transition-opacity duration-150 group-hover:opacity-8 group-focus-visible:opacity-10 group-active:opacity-10"
        />
      </span>
      <span class="relative inline-flex items-center gap-1 transition-colors duration-200" :class="iconColor">
        <MBadge v-if="item.badge != null" :count="item.badge">
          <MIcon v-bind="icon" :size="24" />
        </MBadge>
        <MBadge v-else-if="item.badgeDot" dot>
          <MIcon v-bind="icon" :size="24" />
        </MBadge>
        <MIcon v-else v-bind="icon" :size="24" />
        <span v-if="!top" class="text-label-medium font-medium">{{ item.label }}</span>
      </span>
    </span>
    <span
      v-if="top"
      ref="labelEl"
      class="text-label-medium font-medium transition-colors duration-200"
      :class="[labelColor, hidesLabel && !selected && 'translate-y-3 opacity-0']"
    >{{ item.label }}</span>
  </component>
</template>
