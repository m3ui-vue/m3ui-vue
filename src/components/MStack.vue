<script setup lang="ts">
/**
 * Flex stack with gap, alignment, and optional dividers between items.
 *
 * @slot default The stacked items.
 */
import { Comment, Fragment, computed, useSlots, type VNode } from 'vue'

const props = withDefaults(
  defineProps<{
    /** Stack direction */
    direction?: 'column' | 'row'
    /** Gap between items (ignored when divider is true) */
    gap?: 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    /** Cross-axis alignment */
    align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
    /** Main-axis alignment */
    justify?: 'start' | 'center' | 'end' | 'between' | 'around' | 'evenly'
    /** Allow items to wrap */
    wrap?: boolean
    /** Show dividers between items instead of a gap */
    divider?: boolean
    /** Use inline-flex */
    inline?: boolean
  }>(),
  { direction: 'column', gap: 'md', align: 'stretch', justify: 'start', wrap: false, divider: false, inline: false },
)

const gapClasses: Record<string, string> = {
  none: 'gap-0',
  xs: 'gap-1',
  sm: 'gap-2',
  md: 'gap-4',
  lg: 'gap-6',
  xl: 'gap-8',
}

const alignClasses: Record<string, string> = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
  baseline: 'items-baseline',
}

const justifyClasses: Record<string, string> = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
  between: 'justify-between',
  around: 'justify-around',
  evenly: 'justify-evenly',
}

const classes = computed(() => [
  props.inline ? 'inline-flex' : 'flex',
  props.direction === 'row' ? 'flex-row' : 'flex-col',
  !props.divider && gapClasses[props.gap],
  alignClasses[props.align],
  justifyClasses[props.justify],
  props.wrap && 'flex-wrap',
])

// The rendered children, for the dividers: a v-for's fragment counts as its items, a v-if that's off
// (a comment) as nothing
const slots = useSlots()
function flatChildren(nodes: VNode[]): VNode[] {
  return nodes.flatMap((n) => (n.type === Fragment && Array.isArray(n.children) ? flatChildren(n.children as VNode[]) : n.type === Comment ? [] : [n]))
}

const dividerClass = computed(() =>
  props.direction === 'row' ? 'w-px self-stretch bg-outline-variant' : 'h-px w-full bg-outline-variant',
)
</script>

<template>
  <div :class="classes">
    <template v-if="divider">
      <template v-for="(_, i) in flatChildren(slots.default?.() ?? [])" :key="i">
        <div v-if="i > 0" :class="dividerClass" role="separator" />
        <component :is="_" />
      </template>
    </template>
    <slot v-else />
  </div>
</template>
