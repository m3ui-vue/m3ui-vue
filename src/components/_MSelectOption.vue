<script setup lang="ts">
/**
 * One option of the select family's expressive list (internal): Compose's SelectableDropdownMenuItem in an
 * ExposedDropdownMenu, with MMenuItem's motion. Its corners (MenuDefaults.itemShape(index, count), 12dp all round
 * once selected) morph on FastSpatial; the 20dp check (`selectedLeadingIcon`) slides in on FastSpatial and fades on
 * FastEffects (AnimatedVisibility's expandHorizontally + fadeIn). A change of place (options filtered, added or
 * removed) jumps instead of morphing. The role, id, aria and events come from the parent as attrs.
 */
import { onMounted, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import { FAST_EFFECTS, FAST_SPATIAL, useSpring } from '../composables/_useSpring'
import { selectOptionClasses } from '../composables/_selectMenuStyle'

const props = defineProps<{
  on: boolean
  index: number
  count: number
  disabled?: boolean
  highlighted?: boolean
}>()

const el = ref<HTMLElement | null>(null)
const iconSlot = ref<HTMLElement | null>(null)
const ICON_SPACE = 28 // 20dp icon + 8dp to the label (MenuArrangement)

function radii(): number[] {
  if (props.on) return [12, 12, 12, 12]
  const top = props.index === 0 ? 12 : 4
  const bottom = props.index === props.count - 1 ? 12 : 4
  return [top, top, bottom, bottom]
}

const shape = useSpring(
  () => [...radii(), props.on ? ICON_SPACE : 0],
  ([tl, tr, br, bl, width]) => {
    if (el.value) el.value.style.borderRadius = `${tl}px ${tr}px ${br}px ${bl}px`
    if (iconSlot.value) iconSlot.value.style.width = `${width}px`
  },
  FAST_SPATIAL,
)
const fade = useSpring(
  () => [props.on ? 1 : 0],
  ([opacity]) => { if (iconSlot.value) iconSlot.value.style.opacity = String(opacity) },
  FAST_EFFECTS,
)

// The place comes from the layout: jump, don't morph
watch(() => [props.index, props.count], () => shape.snap())
onMounted(() => { shape.snap(); fade.snap() })
</script>

<template>
  <div ref="el" :class="selectOptionClasses({ on, disabled, highlighted })">
    <!-- -me-2 cancels the flex gap, so the label sits flush while the check is hidden -->
    <span ref="iconSlot" class="-me-2 flex shrink-0 overflow-hidden" style="width: 0; opacity: 0">
      <MIcon name="check" :size="20" class="shrink-0" />
    </span>
    <slot />
  </div>
</template>
