<script setup lang="ts">
/**
 * The field of the dropdown pickers (internal, not exported): MDatePicker, MDateRangePicker, MTimePicker and
 * MColorPicker. An outlined, filled or tonal box that's a button opening the picker's panel or dialog, with its label always
 * floated (cut into the border, inside the box, or above it), a leading icon, the value or a placeholder, an optional
 * clear button and trailing content, and the error or hint below it.
 *
 * Not on _MFieldShell: the label never expands here (no input to follow, nothing to animate), the box is a button
 * whose content lays itself out with a flex gap instead of the shell's padding insets, and the shell's leading-icon
 * slot, affixes and group measuring would add elements these fields don't have. It shares the look through
 * _fieldLayout (fieldBoxClasses, fieldLabelColor, the floated-label constants) and useFieldBg, as the shell does.
 *
 * Renders two or three roots (the label above the box when it sits there, the box, then its message), so the picker keeps its own root element, listeners and attrs;
 * `field` (the box's wrapper, the panel's anchor) and `button` are exposed.
 */
import { computed, ref } from 'vue'
import MIcon from './MIcon.vue'
import { useFieldBg } from '../composables/useFieldBg'
import {
  FIELD_ICON_BOX,
  OUTLINED_FLOATED_LABEL,
  TONAL_FLOATED_LABEL,
  vOverflowTitle,
  aboveLabelAlignClass,
  fieldBoxClasses,
  fieldLabelColor,
  floatedLabelAlignClasses,
  type FieldLabelAlign,
  type FieldLabelPosition,
  type FieldVariant,
} from '../composables/_fieldLayout'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  label?: string
  required?: boolean
  /** The box: outlined (the pickers' default) or filled */
  variant?: FieldVariant
  tonal?: boolean
  /** Where the always-small label sits: cut into the outlined border, inside the box (filled's, tonal's), or above it */
  labelPosition?: FieldLabelPosition
  labelAlignment?: FieldLabelAlign
  disabled?: boolean
  /** Shows the error colors */
  error?: boolean
  /** Whether the picker is open: the box and label take the focused look, and `aria-expanded` */
  open?: boolean
  /** The text shown in the box; empty shows `placeholder` instead (unless `placeholder` is undefined) */
  value?: string
  placeholder?: string
  /** Extra classes on the value (not on the placeholder), e.g. `font-mono` */
  valueClass?: string
  /** The leading icon's name (else the `#leading` slot) */
  icon?: string
  /** Shows a clear button (emits `clear`) */
  clearable?: boolean
  /** The message below the box: an error (role=alert) or a hint, under `messageId` */
  errorMessage?: string | null
  hint?: string
  messageId?: string
  fieldBg?: string
  /**
   * The gap between the leading content and the value, in Tailwind steps: 2 for a 24px icon, 3 for a swatch (the
   * tonal label's start inset follows it)
   */
  gap?: 2 | 3
  /**
   * A disabled field is a disabled `<button>` (out of the tab order) with a keyboard focus look of its own, instead of
   * a focusable button that ignores the pointer
   */
  nativeDisabled?: boolean
}>(), { gap: 2, variant: 'outlined' })

// As _MFieldShell resolves it: Inside for a filled or tonal box, Cutout for an outlined one (a filled box has no border
// to cut into)
const labelPos = computed<FieldLabelPosition>(() => {
  const p = props.labelPosition ?? (props.variant === 'outlined' && !props.tonal ? 'cutout' : 'inside')
  return p === 'cutout' && props.variant !== 'outlined' ? 'inside' : p
})
const labelInside = computed(() => !!props.label && labelPos.value === 'inside')
const labelColor = computed(() =>
  fieldLabelColor({ variant: props.variant, tonal: props.tonal, disabled: !!props.disabled, error: !!props.error, active: !!props.open }),
)

const emit = defineEmits<{ toggle: []; clear: [] }>()

const field = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const { resolvedFieldBg } = useFieldBg(field, () => props.fieldBg)

const GAP = { 2: 'gap-2', 3: 'gap-3' } as const
const LABEL_START = { 2: 'start-12', 3: 'start-13' } as const
// The trailing boxes come 4dp after the value (Compose's 16dp end padding minus the 12dp icon padding): the flex gap
// minus this
const TRAILING_START = { 2: '-ms-1', 3: '-ms-2' } as const

function onClick() {
  if (!props.disabled) emit('toggle')
}

defineExpose({ field, button })
</script>

<template>
  <!-- Label above the box (Compose's TextFieldLabelPosition.Above): 4dp in, and 4dp over it from the picker's gap-1 column -->
  <label
    v-if="label && labelPos === 'above'"
    :class="['px-1 text-body-small transition-colors', aboveLabelAlignClass(labelAlignment), labelColor]"
  >
    {{ label }}<span v-if="required" class="text-error">&nbsp;*</span>
  </label>
  <div ref="field" class="group/field relative" :class="labelPos === 'cutout' ? 'mt-2' : ''" :style="labelPos === 'cutout' ? { '--field-bg': resolvedFieldBg } : undefined">
    <button
      ref="button"
      :aria-invalid="error || undefined"
      :aria-describedby="errorMessage || hint ? messageId : undefined"
      type="button"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :disabled="nativeDisabled ? disabled : undefined"
      :class="[
        'flex h-14 w-full items-center',
        GAP[gap],
        icon ? 'ps-3 pe-4 text-start text-body-large' : 'px-4 text-start text-body-large',
        nativeDisabled ? 'outline-none' : '',
        'transition-[border-color,box-shadow] duration-150',
        disabled ? (nativeDisabled ? 'cursor-not-allowed' : 'pointer-events-none cursor-not-allowed') : 'cursor-pointer',
        fieldBoxClasses({ variant, tonal, disabled, error, active: nativeDisabled ? open || 'focus-visible' : open }),
      ]"
      @click="onClick"
    >
      <MIcon v-if="icon" :name="icon" :size="24" class="me-2 shrink-0" :class="disabled ? 'text-on-surface/38' : 'text-on-surface-variant'" />
      <slot v-else name="leading" />
      <span v-overflow-title v-if="value || placeholder === undefined" class="min-w-0 truncate flex-1" :class="[valueClass, labelInside ? 'pt-4' : '', disabled ? 'text-on-surface/38' : 'text-on-surface']">{{ value }}</span>
      <span v-overflow-title v-else class="min-w-0 truncate flex-1" :class="[labelInside ? 'pt-4' : '', disabled ? 'text-on-surface/38' : 'text-on-surface-variant']">{{ placeholder }}</span>
      <!-- Compose's trailing slot: 48dp boxes flush with the end edge (out of the box's 16dp end padding), the value
           stopping 4dp before them; a 24dp icon then sits 12dp from the edge -->
      <span v-if="clearable || $slots.trailing" class="-me-4 flex shrink-0 items-center" :class="TRAILING_START[gap]">
        <span v-if="clearable" :class="FIELD_ICON_BOX">
          <MIcon
            name="close"
            :size="18"
            class="shrink-0 cursor-pointer text-on-surface-variant hover:text-on-surface"
            @click.stop="emit('clear')"
          />
        </span>
        <span v-if="$slots.trailing" :class="FIELD_ICON_BOX"><slot name="trailing" /></span>
      </span>
    </button>
    <label
      v-if="label && labelPos !== 'above'"
      :class="[
        labelInside ? `${TONAL_FLOATED_LABEL} ${icon ? 'start-13' : LABEL_START[gap]}` : OUTLINED_FLOATED_LABEL,
        floatedLabelAlignClasses(labelInside ? 'inside' : 'cutout', labelAlignment),
        'transition-colors',
        labelColor,
      ]"
    >
      {{ label }}<span v-if="required" class="text-error">&nbsp;*</span>
    </label>
  </div>

  <p v-if="errorMessage" :id="messageId" role="alert" class="px-4 text-body-small text-error">{{ errorMessage }}</p>
  <p v-else-if="hint" :id="messageId" class="px-4 text-body-small text-on-surface-variant">{{ hint }}</p>
</template>
