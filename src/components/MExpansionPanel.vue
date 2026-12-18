<script setup lang="ts">
/**
 * A collapsible section with a smooth height animation (`MCollapse`). Works controlled via v-model, or uncontrolled by
 * simply omitting modelValue. The header takes text props or slots of your own (a colored icon, a title with
 * highlighted parts, a badge before the chevron); `expandable: false` makes it a plain row with nothing to open, and
 * `flush` lets the body run edge to edge (a list).
 *
 * `variant="expressive"` is a tonal tile with extra-large corners (not an M3 spec component: M3 and Compose have no
 * expansion panel; built from the M3 Expressive vocabulary of segmented lists). Expressive panels placed one after
 * another join into a group, 2dp apart with small inner corners; an open one turns secondary-container and springs
 * apart from its neighbors.
 *
 * @slot default Panel body content, revealed with a height animation when open
 * @slot leading The header's start, instead of `icon` (an avatar, a colored icon)
 * @slot title The title, instead of the `title` text (highlighted parts, a chip)
 * @slot subtitle The line below the title, instead of the `subtitle` text
 * @slot trailing Content before the chevron (a count, a status, a button)
 * @event update:modelValue Emitted when the panel is toggled — only meaningful when modelValue is passed
 *   (controlled usage); powers v-model
 * @event after-open The open animation finished
 * @event after-close The close animation finished
 */
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import MCollapse from './MCollapse.vue'
import MIcon from './MIcon.vue'
import { vRipple } from '../directives/vRipple'
import { globalDefault } from '../composables/_useDefaults'
import { useSpring } from '../composables/_useSpring'

const props = withDefaults(defineProps<{
  /** Panel header text (or the `#title` slot) */
  title?: string
  /** Secondary text in the header, below the title */
  subtitle?: string
  /** Leading Material Symbol icon in the header */
  icon?: string
  /**
   * Open/closed state (v-model). Omit it entirely to let the panel manage its own open state internally
   * (uncontrolled).
   */
  modelValue?: boolean
  /** Disables toggling (dimmed) */
  disabled?: boolean
  /** Whether it opens at all: false shows a plain header row, no chevron, not a button (not dimmed, unlike `disabled`) */
  expandable?: boolean
  /** The body with no padding or divider, for edge-to-edge content such as a list */
  flush?: boolean
  /** Unmount the body while closed */
  unmountOnClose?: boolean
  /**
   * Visual style of the panel container. `'expressive'`: a tonal tile with extra-large corners that morph open,
   * grouped with the expressive panels next to it. `createM3UI({ expressive: true })` makes it the default
   */
  variant?: 'outlined' | 'filled' | 'elevated' | 'expressive'
}>(), {
  modelValue: undefined,
  disabled: false,
  expandable: true,
  flush: false,
  unmountOnClose: false,
  variant: () => globalDefault('MExpansionPanel', 'variant', 'outlined'),
})

const emit = defineEmits<{ 'update:modelValue': [boolean]; 'after-open': []; 'after-close': [] }>()

const bodyId = useId()
const internal = ref(false)
const isOpen = computed(() =>
  props.expandable && (props.modelValue !== undefined ? props.modelValue : internal.value),
)

function toggle() {
  if (props.disabled || !props.expandable) return
  const next = !isOpen.value
  if (props.modelValue !== undefined) emit('update:modelValue', next)
  else internal.value = next
}

const wrapperClass = computed(() => {
  if (props.variant === 'filled')   return 'bg-surface-container-low rounded-md'
  if (props.variant === 'elevated') return 'bg-surface-container-low rounded-md shadow-elevation-1'
  return 'rounded-md border border-outline-variant'
})

// ── Expressive ────────────────────────────────────────────────────────────────────────────────────
// Corners as the expressive segmented list (ListItemShapes): extra-large where the group ends, extra-small between
// panels; an open panel is a group of its own with large corners, its neighbors closing their side around it.
const OUTER = 28
const INNER = 4
const OPEN = 20
const GAP = 2
const OPEN_GAP = 8

const x = computed(() => props.variant === 'expressive')
const root = ref<HTMLElement | null>(null)
const chevron = ref<HTMLElement | null>(null)
// The expressive panels right before and after this one, and whether they're open
const prev = ref<'none' | 'closed' | 'open'>('none')
const next = ref<'none' | 'closed' | 'open'>('none')

function neighbor(el: Element | null | undefined): 'none' | 'closed' | 'open' {
  if (!el || !(el as HTMLElement).hasAttribute?.('data-m3-xpanel')) return 'none'
  return (el as HTMLElement).dataset.open === 'true' ? 'open' : 'closed'
}
function measure() {
  const el = root.value
  prev.value = x.value ? neighbor(el?.previousElementSibling) : 'none'
  next.value = x.value ? neighbor(el?.nextElementSibling) : 'none'
}

// [top radius, bottom radius, gap above, chevron turn]
const target = computed<number[]>(() => {
  if (!x.value) return []
  const open = isOpen.value
  const top = open ? OPEN : prev.value === 'closed' ? INNER : OUTER
  const bottom = open ? OPEN : next.value === 'closed' ? INNER : OUTER
  const gap = prev.value === 'none' ? 0 : open || prev.value === 'open' ? OPEN_GAP : GAP
  return [top, bottom, gap, open ? 180 : 0]
})
const { snap } = useSpring(() => target.value, (v) => {
  const el = root.value
  if (!el) return
  if (!v.length) {
    for (const p of ['--m3-xpanel-rt', '--m3-xpanel-rb', 'margin-top']) el.style.removeProperty(p)
    return
  }
  el.style.setProperty('--m3-xpanel-rt', `${v[0]}px`)
  el.style.setProperty('--m3-xpanel-rb', `${v[1]}px`)
  // Only a panel with another one above it gets a gap: the first of a group keeps the consumer's margin
  if (prev.value === 'none' && v[2]! < 0.05) el.style.removeProperty('margin-top')
  else el.style.marginTop = `${v[2]}px`
  if (chevron.value) chevron.value.style.transform = `rotate(${v[3]}deg)`
})

// Neighbors come and go, open and close: watch the parent for that (other panels' data-open)
let observer: MutationObserver | null = null
function observe() {
  observer?.disconnect()
  observer = null
  const parent = root.value?.parentElement
  if (!x.value || !parent || typeof MutationObserver === 'undefined') return
  observer = new MutationObserver(measure)
  observer.observe(parent, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-open', 'data-m3-xpanel'] })
}
onMounted(() => {
  measure()
  snap() // a panel's place on mount isn't an interaction
  observe()
})
watch(x, () => {
  measure()
  snap()
  observe()
}, { flush: 'post' })
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <div
    v-if="x"
    ref="root"
    data-m3-xpanel
    :data-open="isOpen ? 'true' : 'false'"
    class="m3-xpanel overflow-hidden transition-colors duration-200"
    :class="isOpen ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container text-on-surface'"
  >
    <!-- Expressive: a tonal tile; the corners, the gap above and the chevron spring (written by useSpring) -->
    <component
      :is="expandable ? 'button' : 'div'"
      v-ripple="expandable ? { disabled } : false"
      :type="expandable ? 'button' : undefined"
      data-m3-inset-ring="self"
      class="relative flex w-full items-center gap-4 overflow-hidden px-4 py-3 text-start transition-colors duration-150 focus-visible:outline-none"
      :class="expandable ? [
        disabled ? 'cursor-not-allowed opacity-[0.38]' : 'cursor-pointer',
        isOpen ? 'm3-focus-layer:bg-on-secondary-container/10' : 'm3-focus-layer:bg-on-surface/10',
        !disabled && (isOpen ? 'hover:bg-on-secondary-container/8' : 'hover:bg-on-surface/8'),
      ] : ''"
      :aria-expanded="expandable ? isOpen : undefined"
      :aria-controls="expandable ? bodyId : undefined"
      :disabled="expandable ? disabled : undefined"
      @click="toggle"
    >
      <slot name="leading">
        <span
          v-if="icon"
          class="flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-200"
          :class="isOpen ? 'bg-secondary text-on-secondary' : 'bg-secondary-container text-on-secondary-container'"
          data-xpanel-icon
        >
          <MIcon :name="icon" :size="22" />
        </span>
      </slot>
      <div class="min-w-0 flex-1">
        <div class="text-title-medium font-medium"><slot name="title">{{ title }}</slot></div>
        <div
          v-if="subtitle || $slots.subtitle"
          class="text-body-medium"
          :class="isOpen ? 'text-on-secondary-container/80' : 'text-on-surface-variant'"
        ><slot name="subtitle">{{ subtitle }}</slot></div>
      </div>
      <slot name="trailing" />
      <span
        v-if="expandable"
        class="flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-200"
        :class="isOpen ? 'bg-secondary text-on-secondary' : 'bg-surface-container-highest text-on-surface-variant'"
        data-xpanel-chevron
      >
        <span ref="chevron" class="flex"><MIcon name="expand_more" :size="22" /></span>
      </span>
    </component>

    <MCollapse
      v-if="expandable"
      :id="bodyId"
      :open="isOpen"
      :unmount-on-close="unmountOnClose"
      @after-open="emit('after-open')"
      @after-close="emit('after-close')"
    >
      <div class="px-2 pt-2 pb-2">
        <div
          class="overflow-hidden rounded-[16px] bg-surface-container-lowest text-on-surface"
          :class="flush ? '' : 'px-4 py-4'"
          data-xpanel-body
        >
          <slot />
        </div>
      </div>
    </MCollapse>
  </div>

  <div v-else :class="wrapperClass" class="overflow-hidden">
    <!-- Header: a button when it opens, a plain row when it doesn't -->
    <component
      :is="expandable ? 'button' : 'div'"
      :type="expandable ? 'button' : undefined"
      data-m3-inset-ring="self"
      class="flex w-full items-center gap-4 px-5 py-4 text-start transition-colors duration-150 focus-visible:outline-none m3-focus-layer:bg-on-surface/10"
      :class="expandable ? [
        disabled ? 'cursor-not-allowed opacity-[0.38]' : 'cursor-pointer hover:bg-on-surface/8',
        isOpen ? 'bg-on-surface/4' : '',
      ] : ''"
      :aria-expanded="expandable ? isOpen : undefined"
      :aria-controls="expandable ? bodyId : undefined"
      :disabled="expandable ? disabled : undefined"
      @click="toggle"
    >
      <slot name="leading">
        <MIcon v-if="icon" :name="icon" :size="22" class="shrink-0 text-on-surface-variant" />
      </slot>
      <div class="flex-1 min-w-0">
        <div class="text-body-large font-medium text-on-surface"><slot name="title">{{ title }}</slot></div>
        <div v-if="subtitle || $slots.subtitle" class="text-body-small text-on-surface-variant"><slot name="subtitle">{{ subtitle }}</slot></div>
      </div>
      <slot name="trailing" />
      <MIcon
        v-if="expandable"
        name="expand_more"
        :size="22"
        class="shrink-0 text-on-surface-variant transition-transform duration-200"
        :class="isOpen ? 'rotate-180' : ''"
      />
    </component>

    <MCollapse
      v-if="expandable"
      :id="bodyId"
      :open="isOpen"
      :unmount-on-close="unmountOnClose"
      @after-open="emit('after-open')"
      @after-close="emit('after-close')"
    >
      <div v-if="flush" class="border-t border-outline-variant/60"><slot /></div>
      <div v-else class="border-t border-outline-variant/60 px-5 py-4">
        <slot />
      </div>
    </MCollapse>
  </div>
</template>

<style>
@layer base {
  /* Expressive corners: the springing values, extra-large before they're written (server render, first paint) */
  .m3-xpanel {
    border-start-start-radius: var(--m3-xpanel-rt, 28px);
    border-start-end-radius: var(--m3-xpanel-rt, 28px);
    border-end-start-radius: var(--m3-xpanel-rb, 28px);
    border-end-end-radius: var(--m3-xpanel-rb, 28px);
  }
}
</style>
