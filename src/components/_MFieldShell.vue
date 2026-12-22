<script setup lang="ts">
/**
 * The M3 text-field shell shared by every field (internal, not exported): the box's look and padding, the label in
 * each of Compose's TextFieldLabelPosition (inside the box, cut into the outlined border, above the box; or always
 * minimized), the leading icon, `prefix`/`suffix`, the placeholder's fade, the place in an `MTextFieldGroup`, and the
 * `--field-bg` the cutout label paints with. A field draws only what's its own: its input (or trigger) in the default
 * slot, given `boxClass`/`boxStyle` to put on whatever element is the box, its trailing controls in `#trailing` and
 * its messages in `#after`. A field forwards its consumer's `#leading` slot here: any content (an avatar, an icon
 * button) in the leading icon's place, instead of `leadingIcon`. The consumer's attrs (class, style, data-*) and the field's own listeners fall through
 * onto the root.
 *
 * With a native input as the box, the label and the affixes follow it from CSS (`floated: 'peer'`); the input must be
 * the slot's top-level element so they're its `.peer` siblings. Otherwise the field says whether its label floats.
 */
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useSlots, watch } from 'vue'
import MIcon from './MIcon.vue'
import { useFieldBg } from '../composables/useFieldBg'
import {
  fieldLabelSlideClass,
  FIELD_PADDING_END,
  FIELD_END_PX,
  fieldBoxClasses,
  fieldOutlineClasses,
  fieldLabelClasses,
  fieldLabelSlides,
  fieldLabelColor,
  fieldLayoutVariant,
  aboveLabelAlignClass,
  type FieldActive,
  type FieldEndInset,
  type FieldLabelActive,
  type FieldLabelAlign,
  type FieldLabelPosition,
  type FieldVariant,
} from '../composables/_fieldLayout'

const props = withDefaults(defineProps<{
  variant?: FieldVariant
  tonal?: boolean
  labelPosition?: FieldLabelPosition
  labelAlwaysMinimized?: boolean
  labelAlignment?: FieldLabelAlign
  labelExpandedAlignment?: FieldLabelAlign
  label?: string
  required?: boolean
  /** The id of the control the label is for */
  inputId?: string
  /** Rendered as the label's id (the select family's aria-labelledby) */
  labelId?: string
  leadingIcon?: string
  leadingIconFilled?: boolean
  disabled?: boolean
  error?: boolean
  density?: 'default' | 'comfortable' | 'compact'
  multiline?: boolean
  /** End inset of the label and the value: must match the trailing controls */
  rightInset?: FieldEndInset
  fieldBg?: string
  prefix?: string
  suffix?: string
  /** Whether the label floats: `'peer'` follows the native input from CSS */
  floated?: boolean | 'peer'
  /** How the label knows the field is focused (its color) */
  labelActive?: FieldLabelActive
  /** How the box knows the field is focused */
  boxActive?: FieldActive
  /** The field has a placeholder (it hides while the label takes its place, and fades in on focus) */
  placeholder?: boolean
  /** A message (error, hint) shows below the box: it breaks an MTextFieldGroup there */
  hasMessage?: boolean
  /** Vertical padding of the box, instead of the default for its layout and density */
  padding?: { filled?: string; outlined?: string }
  /** The leading icon's vertical position, instead of the default for its layout and density */
  iconPosition?: string
  /** The box pads its own start and end (false: the field's content does, MPhoneInput's country button) */
  inlinePadding?: boolean
}>(), {
  inlinePadding: true,
  variant: 'filled',
  density: 'default',
  rightInset: 'end-4',
  floated: 'peer',
  labelActive: 'peer',
  boxActive: 'focus',
})

// Leading content: the icon, or the consumer's #leading slot (Compose's leadingIcon takes any composable)
const slots = useSlots()
const hasLeading = computed(() => !!props.leadingIcon || !!slots.leading)
// TextFieldImpl measures the leading box (48dp at least, wider if its content is) and starts the text 4dp after it
// (the 16dp start padding less the 12dp icon padding); the expanded label sits there too. A box no wider than
// 48dp keeps the icon's classes; a wider one moves them to `--m3-field-lead`
const leadingEl = ref<HTMLElement | null>(null)
const leadingW = ref(48)
const leadingWide = computed(() => !!slots.leading && leadingW.value > 48)
const leadInset = computed(() => (leadingWide.value ? leadingW.value + 4 : 52))
const leadStartClass = computed(() => (leadingWide.value ? 'start-[var(--m3-field-lead)]' : 'start-13'))

// Compose's TextFieldLabelPosition, resolved: Inside for a filled or tonal field, Cutout for an outlined one (a filled
// field has no border to cut into)
const labelPos = computed<FieldLabelPosition>(() => {
  const p = props.labelPosition ?? (props.variant === 'outlined' && !props.tonal ? 'cutout' : 'inside')
  return p === 'cutout' && props.variant !== 'outlined' ? 'inside' : p
})
/**
 * Where the label and the padding put the value: filled = under an inside label, outlined = centered. A filled or
 * tonal field without a label has no room to keep for one: its value is centered (it sat 8dp low, under nothing)
 */
const layout = computed<FieldVariant>(() =>
  labelPos.value === 'inside' && props.label ? fieldLayoutVariant(props.variant, true) : 'outlined',
)
const labelAbove = computed(() => labelPos.value === 'above')
// No label to expand (Compose's showExpandedLabel = label != null && …): placeholder and affixes always shown
const minimized = computed(() => props.labelAlwaysMinimized || labelAbove.value || !props.label)

const dense = computed(() => !props.multiline && props.density !== 'default')
const verticalPad = computed(() => {
  const custom = layout.value === 'outlined' ? props.padding?.outlined : props.padding?.filled
  if (custom !== undefined) return custom
  if (layout.value === 'outlined') return dense.value ? 'py-0' : 'py-4'
  return props.density === 'compact' ? 'pt-4 pb-0' : props.density === 'comfortable' ? 'pt-5 pb-1' : 'pt-6 pb-2'
})
const affixPad = computed(() => {
  if (layout.value === 'outlined') return dense.value ? 'py-0' : 'py-4'
  return props.density === 'compact' ? 'pt-4 pb-0' : props.density === 'comfortable' ? 'pt-5 pb-1' : 'pt-6 pb-2'
})

// --- MTextFieldGroup: 12dp on the block's outer corners, 4dp where a field meets its neighbor; a field showing a
// message below it breaks the block (Compose's ExpressiveConnectedTextFieldsSample). Measured from the siblings
const inGroup = inject<boolean>('m-text-field-group', false)
const rootEl = ref<HTMLElement | null>(null)
const groupJoin = ref({ top: false, bottom: false })
function measureGroup() {
  const el = rootEl.value
  if (!inGroup || !el) return
  const item = (n: Element | null) => !!n?.hasAttribute('data-m3-field-group-item')
  const prev = el.previousElementSibling
  groupJoin.value = {
    top: item(prev) && !prev!.hasAttribute('data-m3-field-break'),
    bottom: item(el.nextElementSibling) && !props.hasMessage,
  }
}
let groupObserver: MutationObserver | null = null
watch(() => props.hasMessage, () => nextTick(measureGroup))

// --- Prefix / suffix (not in a multiline field): text next to the value, padding the box by its measured width
const prefixEl = ref<HTMLElement | null>(null)
const suffixEl = ref<HTMLElement | null>(null)
const prefixW = ref(0)
const suffixW = ref(0)
const hasPrefix = computed(() => !props.multiline && !!props.prefix)
const hasSuffix = computed(() => !props.multiline && !!props.suffix)
let affixObserver: ResizeObserver | null = null
let leadingObserver: ResizeObserver | null = null
function measureLeading() {
  leadingW.value = Math.max(48, leadingEl.value?.offsetWidth ?? 48)
}
function measureAffixes() {
  prefixW.value = prefixEl.value?.offsetWidth ?? 0
  suffixW.value = suffixEl.value?.offsetWidth ?? 0
}

onMounted(() => {
  measureGroup()
  const parent = rootEl.value?.parentElement
  if (inGroup && parent) {
    // A sibling added, removed, or starting/stopping to show a message
    groupObserver = new MutationObserver(measureGroup)
    groupObserver.observe(parent, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-m3-field-break'] })
  }
  if (typeof ResizeObserver !== 'undefined') affixObserver = new ResizeObserver(measureAffixes)
  watch([prefixEl, suffixEl], ([p, x], old) => {
    for (const e of old ?? []) if (e) affixObserver?.unobserve(e)
    for (const e of [p, x]) if (e) affixObserver?.observe(e)
    measureAffixes()
  }, { immediate: true })
  if (typeof ResizeObserver !== 'undefined') leadingObserver = new ResizeObserver(measureLeading)
  watch(leadingEl, (el, old) => {
    if (old) leadingObserver?.unobserve(old)
    if (el) leadingObserver?.observe(el)
    measureLeading()
  }, { immediate: true })
})
onBeforeUnmount(() => {
  groupObserver?.disconnect()
  affixObserver?.disconnect()
  leadingObserver?.disconnect()
})


// Compose lays the text under the label, whose height eases from 24dp (expanded) to 16dp (minimized) with it
// (textFieldLabelMinHeight + lerp(bodyLarge, bodySmall)): the text, placeholder and affixes sit 8dp lower while
// the label is expanded and rise as it floats. With a native input the expanded state is CSS (unfocused, empty)
const shifts = computed(() =>
  props.floated === 'peer' && layout.value === 'filled' && !props.multiline && (props.density ?? 'default') === 'default'
  && !!props.label && !minimized.value && props.padding?.filled === undefined,
)

// Outlined, multiline, label inside: the textarea's top border is the band that clips its text below the label, so
// the outline is drawn over it (fieldOutlineClasses) and its own border only keeps the geometry
const outlineApart = computed(() => props.multiline && props.variant === 'outlined' && layout.value === 'filled')

const boxClass = computed(() => [
  // m3-field-anim carries the transitions whether or not the text is shifted, so switching shifts eases too
  props.floated === 'peer' ? 'm3-field-anim' : '',
  shifts.value ? 'm3-field-shift' : '',
  props.inlinePadding ? (!hasLeading.value ? 'ps-4' : leadingWide.value ? 'ps-[var(--m3-field-lead)]' : 'ps-13') : '',
  props.inlinePadding ? FIELD_PADDING_END[props.rightInset] : '',
  verticalPad.value,
  outlineApart.value
    ? `${props.tonal ? 'rounded-md' : 'rounded-xs'} border border-transparent bg-transparent`
    : fieldBoxClasses({ variant: props.variant, disabled: !!props.disabled, error: !!props.error, active: props.boxActive, tonal: props.tonal }),
].join(' '))

const boxStyle = computed(() => {
  const style: Record<string, string> = {}
  if (inGroup) {
    const top = groupJoin.value.top ? 4 : 12
    const bottom = groupJoin.value.bottom ? 4 : 12
    style.borderRadius = `${top}px ${top}px ${bottom}px ${bottom}px`
  }
  if (hasPrefix.value) style.paddingInlineStart = `${(hasLeading.value ? leadInset.value : 16) + prefixW.value}px`
  if (hasSuffix.value) style.paddingInlineEnd = `${FIELD_END_PX[props.rightInset] + suffixW.value}px`
  return style
})

// A native input's placeholder: hidden while the label takes its place, else fading in on focus (m3-field-ph below);
// always shown when the label never expands
const placeholderClass = computed(() => {
  if (!props.placeholder) return 'placeholder:text-transparent'
  // Always the fading class, switched on while the label can't take the placeholder's place: toggling
  // labelAlwaysMinimized / labelPosition fades it too, as Compose's placeholderOpacity retargets
  return minimized.value ? 'm3-field-ph m3-field-ph-on' : 'm3-field-ph'
})

const labelClasses = computed(() =>
  fieldLabelClasses({
    variant: layout.value,
    leading: hasLeading.value,
    leadingWide: leadingWide.value,
    right: props.rightInset,
    floated: props.labelAlwaysMinimized ? true : props.floated,
    density: props.multiline ? 'default' : props.density,
    color: fieldLabelColor({ variant: props.variant, disabled: !!props.disabled, error: !!props.error, active: props.labelActive, tonal: props.tonal }),
    align: props.labelAlignment,
    expandedAlign: props.labelExpandedAlignment,
    alwaysMinimized: props.labelAlwaysMinimized,
  }),
)
// The text slides between the expanded and minimized alignments (Compose lerps the label's x); on the outlined border it paints its own cutout
const labelSlides = computed(() =>
  fieldLabelSlides({ variant: layout.value, align: props.labelAlignment, expandedAlign: props.labelExpandedAlignment, alwaysMinimized: props.labelAlwaysMinimized }),
)
const aboveLabelColor = computed(() =>
  [
    fieldLabelColor({ variant: props.variant, disabled: !!props.disabled, error: !!props.error, active: 'focus-within', tonal: props.tonal }),
    aboveLabelAlignClass(props.labelAlignment),
  ].join(' '),
)

const iconPos = computed(() => {
  if (props.iconPosition) return props.iconPosition
  if (props.multiline) return 'top-[55%] -translate-y-1/2'
  if (dense.value) return 'top-1/2 -translate-y-1/2'
  return layout.value === 'filled' ? 'top-4.5' : 'top-4'
})

// Shown while the label is minimized: from CSS with a native input, else from `floated`; FastEffects ≈ 110ms
const affixClasses = computed(() => [
  'pointer-events-none absolute inset-y-0 flex items-center whitespace-pre text-body-large',
  // Opacity on FastEffects (~110ms); the rise with the label (its 200ms standard ease)
  '[transition:opacity_110ms,translate_200ms_cubic-bezier(0.4,0,0.2,1)]',
  shifts.value ? 'translate-y-2 peer-focus:translate-y-0 peer-[&:not(:placeholder-shown)]:translate-y-0' : '',
  affixPad.value,
  props.disabled ? 'text-on-surface/38' : 'text-on-surface-variant',
  minimized.value || props.floated === true
    ? ''
    : props.floated === 'peer' ? 'opacity-0 peer-focus:opacity-100 peer-[&:not(:placeholder-shown)]:opacity-100' : 'opacity-0',
])

const fieldBgEl = ref<HTMLElement | null>(null)
const { resolvedFieldBg } = useFieldBg(fieldBgEl, () => props.fieldBg)

defineExpose({ root: rootEl, field: fieldBgEl, layout, labelPos })
</script>

<template>
  <div
    ref="rootEl"
    class="group flex flex-col gap-1"
    :data-m3-field-group-item="inGroup || undefined"
    :data-m3-field-break="inGroup && hasMessage ? '' : undefined"
  >
    <!-- Label above the box (Compose's TextFieldLabelPosition.Above): always small, 4dp in and 4dp over it -->
    <label v-if="labelAbove && label" :id="labelId" :for="inputId" class="px-1 text-body-small" :class="aboveLabelColor">
      {{ label }}<span v-if="required" class="text-error">&nbsp;*</span>
    </label>
    <!--
      --field-bg: background behind a label cut into the outlined border. Auto-detected from the nearest opaque
      ancestor (useFieldBg); overridable via fieldBg; falls back to surface.
    -->
    <div
      ref="fieldBgEl"
      class="group/field relative"
      :class="labelPos === 'cutout' ? 'mt-2' : ''"
      :style="{
        ...(labelPos === 'cutout' ? { '--field-bg': resolvedFieldBg } : {}),
        ...(leadingWide ? { '--m3-field-lead': `${leadInset}px` } : {}),
      }"
    >
      <!-- #leading (TextFieldImpl: a minimumInteractiveComponentSize box at the start, its content centered in it):
           at least 48dp wide, centered on the 24dp icon's center: up to 48dp it stands in the icon's place, wider
           it grows from the start and the text and label move past it (measured). It takes clicks (an icon button) -->
      <div
        v-if="$slots.leading"
        data-field-leading
        class="absolute start-0 z-1 flex h-6 min-w-12 items-center justify-center"
        :class="[iconPos, disabled ? 'text-on-surface/38' : 'text-on-surface-variant']"
      >
        <div ref="leadingEl" class="flex min-h-12 min-w-12 shrink-0 items-center justify-center">
          <slot name="leading" />
        </div>
      </div>
      <div
        v-else-if="leadingIcon"
        class="pointer-events-none absolute start-3 flex"
        :class="[iconPos, disabled ? 'text-on-surface/38' : 'text-on-surface-variant']"
      >
        <MIcon :name="leadingIcon" :size="24" :filled="leadingIconFilled" />
      </div>

      <slot :box-class="boxClass" :box-style="boxStyle" :placeholder-class="placeholderClass" :layout="layout" />

      <span
        v-if="outlineApart"
        data-field-outline
        aria-hidden="true"
        :class="fieldOutlineClasses({ error: !!error, tonal })"
        :style="{ borderRadius: boxStyle.borderRadius }"
      />

      <span v-if="hasPrefix" ref="prefixEl" aria-hidden="true" :class="[affixClasses, hasLeading ? leadStartClass : 'start-4']">{{ prefix }}</span>
      <span v-if="hasSuffix" ref="suffixEl" aria-hidden="true" :class="[affixClasses, rightInset]">{{ suffix }}</span>

      <label v-if="!labelAbove" :id="labelId" :for="inputId" :class="labelClasses">
        <span v-if="labelSlides" :class="fieldLabelSlideClass(layout)">{{ label }}<span v-if="required" class="text-error">&nbsp;*</span></span>
        <template v-else>{{ label }}<span v-if="required" class="text-error">&nbsp;*</span></template>
      </label>

      <slot name="trailing" :layout="layout" />
    </div>

    <slot name="after" />
  </div>
</template>

<style>
/*
 * A native input's placeholder fade (Compose's placeholderOpacity): in on SlowEffects (~230ms) when an empty field
 * takes focus, out on FastEffects (~110ms). Browsers don't transition ::placeholder itself, so a registered number on
 * the input animates, and the placeholder (which inherits it) mixes its color with it.
 */
@property --m3-field-ph {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}
.m3-field-ph {
  --m3-field-ph: 0;
}
.m3-field-ph:focus,
.m3-field-ph-on {
  --m3-field-ph: 1;
}
/*
 * The rise of the text under an expanding label (see `shifts`): while it's expanded (unfocused, empty) the box's
 * content sits 8px lower, the same height kept (padding moves from the bottom to the top), and eases up with the
 * label's own 200ms transition. One transition list for both classes: they sit on the same input, and these rules
 * are unlayered, so they'd also drop the border transition the input gets from its utilities if they didn't
 * repeat it.
 */
.m3-field-anim,
.m3-field-ph,
.m3-field-shift {
  transition-property: border-color, box-shadow, --m3-field-ph, padding-top, padding-bottom;
  transition-duration: 150ms, 150ms, 110ms, 200ms, 200ms;
  transition-timing-function: ease, ease, ease-out, cubic-bezier(0.4, 0, 0.2, 1), cubic-bezier(0.4, 0, 0.2, 1);
}
.m3-field-ph:focus,
.m3-field-ph-on {
  transition-duration: 150ms, 150ms, 230ms, 200ms, 200ms;
}
.m3-field-shift:not(:focus):placeholder-shown {
  padding-top: 2rem;
  padding-bottom: 0;
}
.m3-field-ph::placeholder {
  color: color-mix(in srgb, var(--color-on-surface-variant) calc(var(--m3-field-ph) * 100%), transparent);
}
</style>
