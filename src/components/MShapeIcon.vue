<script setup lang="ts">
/**
 * An icon on an M3 Expressive shape, in one piece: the shape in a color role, the icon in its content color. The shape
 * morphs into `activeShape` under the pointer and while `selected`. Decorative by default (hidden from screen
 * readers); give it a `label` when it says something the text around it doesn't. Not an M3 spec component: built from
 * MaterialShapes and the color roles.
 *
 * @slot default Instead of the icon: initials, an image, a number
 */
import { computed, ref } from 'vue'
import { ROLE_FILLED, ROLE_TONAL, type RoleColor } from '../composables/_roleColors'
import MIcon from './MIcon.vue'
import MShape, { type ShapeName } from './MShape.vue'

const props = withDefaults(defineProps<{
  /** Material Symbol */
  icon?: string
  /** One of M3's 35 shapes */
  shape?: ShapeName
  /** The shape it morphs into on hover and while `selected`; false keeps it still */
  activeShape?: ShapeName | false
  /** The color role; `neutral` is a plain surface */
  color?: RoleColor | 'neutral'
  /** `tonal`: the role's container color; `filled`: the role color itself */
  variant?: 'tonal' | 'filled'
  /** Its width and height, px */
  size?: number
  /** The icon's size, px (default about half of `size`) */
  iconSize?: number
  /** Holds `activeShape` and fills the icon. Also the way to morph it when the pointer is over what contains it */
  selected?: boolean
  /** Morphs while the pointer is over it */
  hover?: boolean
  /** Read by screen readers; without it it's hidden from them */
  label?: string
}>(), {
  shape: 'Cookie7Sided',
  activeShape: 'Sunny',
  color: 'primary',
  variant: 'tonal',
  size: 44,
  hover: true,
})

const over = ref(false)
const current = computed(() => (props.activeShape && (props.selected || (props.hover && over.value)) ? props.activeShape : props.shape))
const surface = computed(() => {
  if (props.color === 'neutral') return props.variant === 'filled' ? 'bg-inverse-surface text-inverse-on-surface' : 'bg-surface-container-highest text-on-surface-variant'
  return (props.variant === 'filled' ? ROLE_FILLED : ROLE_TONAL)[props.color]
})
// A finger leaves nothing hovering
const enter = (e: PointerEvent) => { over.value = e.pointerType !== 'touch' }
</script>

<template>
  <MShape
    :shape="current"
    class="m3-shape-icon"
    :style="{ width: `${size}px`, height: `${size}px` }"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
    @pointerenter="enter"
    @pointerleave="over = false"
  >
    <span class="flex size-full items-center justify-center transition-colors duration-250 ease-emphasized motion-reduce:transition-none" :class="surface">
      <slot>
        <MIcon v-if="icon" :name="icon" :size="iconSize ?? Math.round(size * 0.54)" :filled="selected" />
      </slot>
    </span>
  </MShape>
</template>

<style>
@layer base {
  .m3-shape-icon {
    flex-shrink: 0;
  }
}
</style>
