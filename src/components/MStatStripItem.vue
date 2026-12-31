<script setup lang="ts">
/**
 * One number of an MStatStrip: an icon on an expressive shape, the value (it rolls to each new one, MAnimatedNumber)
 * and its label. With a click listener or a `to` it's a button or a link, and its icon and corners morph under the
 * pointer and while pressed. Not an M3 spec component.
 *
 * @slot value The value, drawn your way: `{ value }`
 * @slot trailing At the end (a sparkline, a badge)
 * @event click It was clicked; listening makes it a button
 */
import { computed, getCurrentInstance, inject, ref } from 'vue'
import type { RoleColor } from '../composables/_roleColors'
import { formatStatValue } from '../composables/_statValue'
import { useItemLink, type ItemLink } from '../composables/_useItemLink'
import { useLocale } from '../composables/useLocale'
import MAnimatedNumber from './MAnimatedNumber.vue'
import MShapeIcon from './MShapeIcon.vue'
import type { ShapeName } from './MShape.vue'
import { STAT_STRIP_KEY } from './MStatStrip.vue'

const props = withDefaults(defineProps<{
  /** The amount; text is shown as it is */
  value: string | number
  /** What it is */
  label: string
  /** A little more, after the label ("of 12") */
  sub?: string
  /** Material Symbol */
  icon?: string
  /** The icon's shape */
  shape?: ShapeName
  /** The shape it morphs into under the pointer and while `selected`; false keeps it still */
  activeShape?: ShapeName | false
  /** The icon's color role */
  color?: RoleColor | 'neutral'
  /** Where it goes: a vue-router location, or a URL */
  to?: ItemLink
  /** Highlighted: the number a filter or a chart below is showing */
  selected?: boolean
  disabled?: boolean
  /** A numeric value rolls in from 0 and to each new value */
  animated?: boolean
  /** Intl.NumberFormat options for a numeric value */
  format?: Intl.NumberFormatOptions
  /** BCP-47 language for the value; default the app's */
  locale?: string
  /** A placeholder instead of the value */
  loading?: boolean
}>(), {
  shape: 'Cookie7Sided',
  activeShape: 'Sunny',
  color: 'primary',
  animated: true,
  to: undefined,
})
const emit = defineEmits<{ click: [MouseEvent] }>()

const t = useLocale()
const strip = inject(STAT_STRIP_KEY, null)
const link = useItemLink()
const instance = getCurrentInstance()
const interactive = computed(() => !!props.to || !!instance?.vnode.props?.onClick)
const root = computed(() => (interactive.value ? link(props) : { tag: 'div', attrs: {} }))
const waiting = computed(() => props.loading || strip?.loading())
const text = computed(() => formatStatValue(props.value, props.format, props.locale ?? t.lang))
const over = ref(false)
</script>

<template>
  <component
    :is="root.tag"
    v-bind="root.attrs"
    class="m3-stat-strip-item"
    :class="[
      selected ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container-high text-on-surface',
      interactive && !disabled && 'm3-stat-strip-item-interactive cursor-pointer',
      disabled && 'opacity-38',
      'outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary focus-visible:-outline-offset-3',
    ]"
    :aria-pressed="root.tag === 'button' && selected ? 'true' : undefined"
    :data-selected="selected || undefined"
    :aria-busy="waiting || undefined"
    @click="emit('click', $event)"
    @pointerenter="over = $event.pointerType !== 'touch'"
    @pointerleave="over = false"
  >
    <MShapeIcon v-if="icon" :icon="icon" :shape="shape" :active-shape="activeShape" :color="color" :size="44" :hover="false" :selected="selected || (interactive && !disabled && over)" />
    <span class="flex min-w-0 flex-1 flex-col text-start">
      <span v-if="waiting" class="my-1 h-5 w-16 max-w-full animate-pulse rounded-sm bg-current opacity-10 motion-reduce:animate-none" />
      <span v-else class="truncate text-title-large font-medium tabular-nums">
        <slot name="value" :value="value">
          <MAnimatedNumber v-if="animated && typeof value === 'number'" :value="value" :from="0" :format="format" :locale="locale" />
          <template v-else>{{ text }}</template>
        </slot>
      </span>
      <span class="truncate text-label-medium" :class="!selected && 'text-on-surface-variant'">
        {{ label }}<span v-if="sub" class="opacity-80"> · {{ sub }}</span>
      </span>
    </span>
    <slot name="trailing" />
  </component>
</template>

<style>
@layer base {
  .m3-stat-strip-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    min-height: 72px;
    padding: 12px 16px;
  }
}
/* Each corner is the strip's (large) or one between pieces (small); see MStatStrip */
.m3-stat-strip-item {
  border-start-start-radius: var(--m3-stat-ss, 6px);
  border-start-end-radius: var(--m3-stat-se, 6px);
  border-end-end-radius: var(--m3-stat-ee, 6px);
  border-end-start-radius: var(--m3-stat-es, 6px);
  /* FastSpatial of the app's motion scheme, sampled in theme.css */
  transition: border-radius var(--m3-focus-ring-duration) var(--m3-focus-ring-easing), background-color 250ms cubic-bezier(0.2, 0, 0, 1), color 250ms cubic-bezier(0.2, 0, 0, 1);
}
.m3-stat-strip-item[data-selected],
.m3-stat-strip-item-interactive:active {
  border-radius: 24px;
}
.m3-stat-strip-item-interactive::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: currentColor;
  opacity: 0;
  pointer-events: none;
  transition: opacity 150ms linear;
}
.m3-stat-strip-item-interactive:hover::before { opacity: 0.08; }
.m3-stat-strip-item-interactive:active::before { opacity: 0.1; }
@media (prefers-reduced-motion: reduce) { .m3-stat-strip-item { transition: none; } }
</style>
