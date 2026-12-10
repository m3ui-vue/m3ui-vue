<script setup lang="ts">
/**
 * The standard single- or multi-line text input, filled or outlined, with floating label.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `inputmode`, `enterkeyhint`,
 * `maxlength`, `pattern`, `readonly`, `aria-*`, native listeners like `@keydown`) goes on the `<input>` (or
 * `<textarea>`).
 *
 * @slot trailing Custom trailing content (e.g. an icon button) — replaces the built-in clear button when
 *   present
 * @event update:modelValue Emitted on every keystroke — powers v-model
 * @event debounced Emitted debounce ms after the user stops typing (only when debounce > 0)
 * @event blur Emitted when the field loses focus (wire vee-validate's `handleBlur` / Vuelidate's `$touch` here)
 * @event focus Emitted when the field gains focus
 */
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useId, useSlots, watch } from "vue";
import MIcon from "./MIcon.vue";
import { useAutoGrow } from "../composables/useAutoGrow";
import { useFieldBg } from "../composables/useFieldBg";
import { useDebounce } from "../composables/useDebounce";
import { useLocale } from '../composables/useLocale'
import { useFieldValidation } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import { useSplitAttrs } from '../composables/_splitAttrs'
import { FIELD_PADDING_END, fieldLabelClasses, fieldLabelColor, fieldLayoutVariant, vOverflowTitle, type FieldEndInset, fieldBoxClasses } from '../composables/_fieldLayout'

defineOptions({ inheritAttrs: false })

const locale = useLocale()
const props = withDefaults(
  defineProps<{
    /** Bound value (v-model) */
    modelValue: string | number;
    /** Field label */
    label: string;
    /** Placeholder, shown while the field is focused and empty (the label sits above it then, as in M3) */
    placeholder?: string;
    /** HTML input type */
    type?: string;
    /** Visual style */
    variant?: "filled" | "outlined";
    /**
     * The expressive look (Compose's `roundedShape` + `tonalColors()`, its ExpressiveTextFieldSample): 12dp corners
     * all round; filled on `surface-container` with no indicator line, outlined with an `outline-variant` border and
     * its label inside the box. The label stays `on-surface-variant` when focused
     */
    tonal?: boolean;
    /**
     * Where the label sits (Compose's TextFieldLabelPosition): `'inside'` the box (filled's default, and a tonal
     * outlined field's), `'cutout'` into the outlined border (outlined's default; a filled field keeps it inside), or
     * `'above'` the box, always small, 4dp over it
     */
    labelPosition?: 'inside' | 'cutout' | 'above';
    /**
     * Keeps the label small even when the field is empty and unfocused (Compose's `isAlwaysMinimized`), so the
     * placeholder shows next to it
     */
    labelAlwaysMinimized?: boolean;
    /**
     * Text before the value, e.g. `www.` or `$` (Compose's `prefix`). Shown while the field is focused or has a value
     * (always with the label above or always minimized), fading on FastEffects. Single-line fields only
     */
    prefix?: string;
    /** Text after the value, e.g. `.com` or `kg` (Compose's `suffix`); shown like `prefix`. Single-line fields only */
    suffix?: string;
    /**
     * Puts the field in error state (red border and label). A string is also the message, so a validation
     * library's error plugs straight in: `:error="errors.email"`
     */
    error?: boolean | string;
    /** Error message shown below the field (only visible when error is true) */
    errorLabel?: string;
    /**
     * Validation rules: functions `(value, ctx) => true | 'message'` (may be async; see the built-in `required`,
     * `email`, `minLength`…) or a Standard Schema (zod, valibot…). Checked in order; the first failure is shown
     */
    rules?: ValidationRule | ValidationRule[];
    /** When the rules are checked and shown: on leaving the field (default; live after that), while typing, or only on submit (`MForm`) */
    validateOn?: ValidateOn;
    /** Wait this long (ms) after the value stops changing before re-checking (one request for an async rule, not one per key). Defaults to its `MForm`'s */
    validateDebounce?: number;
    /** Native `name`; also the key of this field in its `MForm`'s values, errors and schema */
    name?: string;
    /** Hint text shown below the field */
    hint?: string;
    /** Disables the field */
    disabled?: boolean;
    /** Marks as required — adds a red asterisk after the label; inside an `MForm` or with `rules`, also validates it */
    required?: boolean;
    /** Renders a textarea instead of an input */
    multiline?: boolean;
    /** Textarea rows (when multiline); with autoGrow, the fewest it shrinks to */
    rows?: number;
    /** Multiline only: grows with the text from `rows` up to `maxRows`, instead of a fixed height with a drag handle */
    autoGrow?: boolean;
    /** With autoGrow, the most rows it grows to before scrolling. Unset grows without limit */
    maxRows?: number;
    /** Passed through to the native autocomplete attribute */
    autocomplete?: string;
    /** Material Symbol shown before the input */
    leadingIcon?: string;
    /** Fills the leading icon (Material Symbols' FILL axis, as `MIcon`'s `filled`): Compose's samples use `Icons.Filled` */
    leadingIconFilled?: boolean;
    /** Show a clear button when the field has a value */
    clearable?: boolean;
    /**
     * Overrides the auto-detected background color used to cut the floating label out of the outlined border
     */
    fieldBg?: string;
    /** Delay (ms) before firing the @debounced event. v-model always updates immediately */
    debounce?: number;
    /**
     * Height of a single-line field: `default` 56px (M3's), `comfortable` 48px, `compact` 40px, for dense forms,
     * toolbars and tables. M3 itself has only the 56px field; multiline fields ignore it
     */
    density?: "default" | "comfortable" | "compact";
  }>(),
  {
    type: "text",
    variant: "filled",
    rows: 3,
    clearable: false,
    debounce: 0,
    density: "default",
  },
);

const emit = defineEmits<{ "update:modelValue": [string]; debounced: [string]; blur: [FocusEvent]; focus: [FocusEvent] }>();

const { rootAttrs, inputAttrs, attrId } = useSplitAttrs();
const autoId = useId();
const id = computed(() => attrId() ?? autoId);
const slots = useSlots();

const fieldBgEl = ref<HTMLElement | null>(null);
const { resolvedFieldBg } = useFieldBg(fieldBgEl, () => props.fieldBg);

const { debounced: emitDebounced, cancel: cancelDebounce } = useDebounce((v: string) => emit("debounced", v), props.debounce)

const textareaEl = ref<HTMLTextAreaElement | null>(null);
const inputOnlyEl = ref<HTMLInputElement | null>(null);
const fieldEl = computed(() => textareaEl.value ?? inputOnlyEl.value);

const validation = useFieldValidation({
  value: () => props.modelValue,
  rules: () => props.rules,
  required: () => props.required,
  error: () => props.error,
  errorLabel: () => props.errorLabel,
  name: () => props.name,
  validateOn: () => props.validateOn,
  validateDebounce: () => props.validateDebounce,
  disabled: () => props.disabled,
  focus: () => fieldEl.value?.focus(),
  el: () => fieldEl.value,
  setValue: (v) => emit("update:modelValue", v as string),
});
const { hasError, message: errorMessage, messageId } = validation;
const isDisabled = validation.disabled;
// Compose's TextFieldLabelPosition, resolved: Inside for a filled or tonal field, Cutout for an outlined one
const labelPos = computed<'inside' | 'cutout' | 'above'>(() => {
  const p = props.labelPosition ?? (props.variant === 'outlined' && !props.tonal ? 'cutout' : 'inside')
  return p === 'cutout' && props.variant !== 'outlined' ? 'inside' : p
})
const layout = computed(() => labelPos.value === 'cutout' ? 'outlined' : labelPos.value === 'inside' ? fieldLayoutVariant(props.variant, true) : 'outlined');
const labelAbove = computed(() => labelPos.value === 'above')
// The placeholder shows whenever the label isn't taking its place: always with the label above or minimized
const placeholderAlways = computed(() => labelAbove.value || props.labelAlwaysMinimized)

// Inside an MTextFieldGroup: 12dp on the block's outer corners, 4dp where this field meets its neighbor. A field
// with a message below it breaks the block (the sample's error state); measured from the siblings, like MMenuItem
const inGroup = inject<boolean>('m-text-field-group', false)
const rootEl = ref<HTMLElement | null>(null)
const groupJoin = ref<{ top: boolean; bottom: boolean }>({ top: false, bottom: false })
const showsMessage = computed(() => !!(errorMessage.value || props.hint))
function measureGroup() {
  const el = rootEl.value
  if (!inGroup || !el) return
  const item = (n: Element | null) => !!n?.hasAttribute('data-m3-field-group-item')
  const prev = el.previousElementSibling
  groupJoin.value = {
    top: item(prev) && !prev!.hasAttribute('data-m3-field-break'),
    bottom: item(el.nextElementSibling) && !showsMessage.value,
  }
}
const groupRadius = computed(() => {
  if (!inGroup) return undefined
  const top = groupJoin.value.top ? 4 : 12
  const bottom = groupJoin.value.bottom ? 4 : 12
  return { borderRadius: `${top}px ${top}px ${bottom}px ${bottom}px` }
})
let groupObserver: MutationObserver | null = null
onMounted(() => {
  measureGroup()
  const parent = rootEl.value?.parentElement
  if (!inGroup || !parent) return
  // A sibling added, removed or starting/stopping to show a message
  groupObserver = new MutationObserver(measureGroup)
  groupObserver.observe(parent, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-m3-field-break'] })
})
onBeforeUnmount(() => groupObserver?.disconnect())
watch(showsMessage, () => nextTick(measureGroup))

function onBlur(event: FocusEvent) {
  validation.onBlur();
  emit("blur", event);
}
useAutoGrow(() => (props.multiline && props.autoGrow ? textareaEl.value : null), {
  minRows: () => props.rows,
  maxRows: () => props.maxRows,
  value: () => props.modelValue,
});

const showClear = computed(() => props.clearable && String(props.modelValue).length > 0 && !isDisabled.value)

// The label and the text both stop before a trailing button (the #trailing slot or the clear button)
const rightInset = computed<FieldEndInset>(() => (slots.trailing || props.clearable ? "end-12" : "end-4"));

// Prefix / suffix (single-line only): text drawn next to the value, which pads the input by its measured width
const prefixEl = ref<HTMLElement | null>(null)
const suffixEl = ref<HTMLElement | null>(null)
const prefixW = ref(0)
const suffixW = ref(0)
let affixObserver: ResizeObserver | null = null
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  affixObserver = new ResizeObserver(() => {
    prefixW.value = prefixEl.value?.offsetWidth ?? 0
    suffixW.value = suffixEl.value?.offsetWidth ?? 0
  })
  watch([prefixEl, suffixEl], ([p, x], [op, ox]) => {
    for (const e of [op, ox]) if (e) affixObserver!.unobserve(e)
    for (const e of [p, x]) if (e) affixObserver!.observe(e)
    prefixW.value = p?.offsetWidth ?? 0
    suffixW.value = x?.offsetWidth ?? 0
  }, { immediate: true })
})
onBeforeUnmount(() => affixObserver?.disconnect())
const hasPrefix = computed(() => !props.multiline && !!props.prefix)
const hasSuffix = computed(() => !props.multiline && !!props.suffix)
const END_PX: Record<FieldEndInset, number> = { 'end-4': 16, 'end-10': 40, 'end-12': 48, 'end-16': 64, 'end-24': 96 }
const inputStyle = computed(() => ({
  ...groupRadius.value,
  ...(hasPrefix.value ? { paddingInlineStart: `${(props.leadingIcon ? 48 : 16) + prefixW.value}px` } : {}),
  ...(hasSuffix.value ? { paddingInlineEnd: `${END_PX[rightInset.value] + suffixW.value}px` } : {}),
}))
// The input's own vertical padding, which the affixes copy so their text lines up with the value
const verticalPad = computed(() => {
  if (layout.value === 'outlined') return props.density !== 'default' ? 'py-0' : 'py-4'
  return props.density === 'compact' ? 'pt-4 pb-0' : props.density === 'comfortable' ? 'pt-5 pb-1' : 'pt-6 pb-2'
})
// Shown while focused or filled (the label is minimized then); always when the label never expands. FastEffects ≈ 110ms
const affixClasses = computed(() => [
  'pointer-events-none absolute inset-y-0 flex items-center whitespace-pre text-body-large transition-opacity duration-[110ms]',
  verticalPad.value,
  isDisabled.value ? 'text-on-surface/38' : 'text-on-surface-variant',
  placeholderAlways.value ? '' : 'opacity-0 peer-focus:opacity-100 peer-[&:not(:placeholder-shown)]:opacity-100',
])

const inputClasses = computed(() => {
  const pl = props.leadingIcon ? "ps-12" : "ps-4";
  const pr = FIELD_PADDING_END[rightInset.value];
  const dense = !props.multiline && props.density !== "default";
  const size = props.multiline
    ? (props.autoGrow ? "resize-none min-h-[56px]" : "resize-y min-h-[56px]")
    : props.density === "compact" ? "h-10" : props.density === "comfortable" ? "h-12" : "h-14";
  const base = [
    "peer block w-full text-body-large text-on-surface outline-none",
    // The placeholder hides while the label takes its place (unless it's above or always minimized); then it fades
    // in on focus like Compose's (m3-field-ph, below)
    props.placeholder ? (placeholderAlways.value ? "placeholder:text-on-surface-variant" : "m3-field-ph") : "placeholder:text-transparent",
    "transition-[border-color,border-width] duration-150",
    "disabled:cursor-not-allowed disabled:text-on-surface/38",
    hasError.value ? "caret-error" : "caret-primary",
    size,
    pl,
    pr,
  ];

  const box = fieldBoxClasses({ variant: props.variant ?? "filled", disabled: isDisabled.value, error: hasError.value, active: "focus", tonal: props.tonal });
  if (layout.value === "outlined") {
    // A dense box is too short for 16px padding: the input centers its own line
    return [...base, dense ? "py-0" : "py-4", box].join(" ");
  }

  return [
    ...base,
    // Multiline: the label's 24px band is a transparent top border rather than padding, so text scrolled up is
    // clipped below the label (at the padding box) instead of running behind it; the background still fills it
    props.multiline
      ? "border-t-24 border-t-transparent pb-2"
      : props.density === "compact"
        ? "pt-4 pb-0"
        : props.density === "comfortable"
          ? "pt-5 pb-1"
          : "pt-6 pb-2",
    box,
  ].join(" ");
});

const aboveLabelColor = computed(() => fieldLabelColor({ variant: props.variant, disabled: isDisabled.value, error: hasError.value, active: 'focus-within', tonal: props.tonal }))

const labelClasses = computed(() =>
  fieldLabelClasses({
    variant: layout.value,
    leading: !!props.leadingIcon,
    right: rightInset.value,
    floated: props.labelAlwaysMinimized ? true : 'peer',
    density: props.multiline ? 'default' : props.density,
    color: fieldLabelColor({ variant: props.variant, disabled: false, error: hasError.value, active: 'peer', tonal: props.tonal }),
  }),
);

// Ours (the message below the field) plus any the consumer passed
function describedBy() {
  return [errorMessage.value || props.hint ? messageId : '', inputAttrs()['aria-describedby']].filter(Boolean).join(' ') || undefined;
}

function onInput(event: Event) {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement;
  emit("update:modelValue", target.value);
  if (props.debounce > 0) emitDebounced(target.value)
}

defineExpose({
  /** The `<input>` (or `<textarea>`) element */
  inputEl: fieldEl,
  /** Focuses the field */
  focus: (options?: FocusOptions) => fieldEl.value?.focus(options),
  /** Takes focus away from the field */
  blur: () => fieldEl.value?.blur(),
  /** Selects all its text */
  select: () => fieldEl.value?.select(),
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
  /** Selects part of its text (e.g. a file name without its extension) */
  setSelectionRange: (start: number, end: number, direction?: 'forward' | 'backward' | 'none') => fieldEl.value?.setSelectionRange(start, end, direction),
})
</script>

<template>
  <div
    ref="rootEl"
    class="group flex flex-col gap-1"
    v-bind="rootAttrs()"
    :data-m3-field-group-item="inGroup || undefined"
    :data-m3-field-break="inGroup && showsMessage ? '' : undefined"
  >
    <!-- Label above the box (Compose's TextFieldLabelPosition.Above): always small, 4dp in and 4dp over it -->
    <label v-if="labelAbove && label" :for="id" class="px-1 text-body-small" :class="aboveLabelColor">
      {{ label }}<span v-if="required" class="text-error">&nbsp;*</span>
    </label>
    <!--
      --field-bg: background behind the floating label in outlined mode, so it
      "cuts through" the border. Auto-detected from the nearest opaque ancestor
      (see resolveBg); overridable via the fieldBg prop; falls back to surface.
    -->
    <div
      ref="fieldBgEl"
      class="relative"
      :class="labelPos === 'cutout' ? 'mt-2' : ''"
      :style="labelPos === 'cutout' ? { '--field-bg': resolvedFieldBg } : undefined"
    >
      <div
        v-if="leadingIcon"
        class="pointer-events-none absolute start-3.5 flex"
        :class="[
          multiline ? 'top-[55%] -translate-y-1/2' : density !== 'default' ? 'top-1/2 -translate-y-1/2' : layout === 'filled' ? 'top-4.5' : 'top-4',
          isDisabled ? 'text-on-surface/38' : 'text-on-surface-variant',
        ]"
      >
        <MIcon :name="leadingIcon" :size="24" :filled="leadingIconFilled" />
      </div>

      <textarea
        v-if="multiline"
        ref="textareaEl"
        v-bind="inputAttrs()"
        :id="id"
        :value="String(modelValue)"
        :rows="rows"
        :name="name"
        :disabled="isDisabled"
        :required="required"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
        :placeholder="placeholder || ' '"
        :class="inputClasses"
        :style="inputStyle"
        @input="onInput"
        @blur="onBlur"
        @focus="emit('focus', $event)"
      />
      <input
        v-else
        ref="inputOnlyEl"
        v-bind="inputAttrs()"
        :id="id"
        :type="type"
        :value="modelValue"
        :name="name"
        :disabled="isDisabled"
        :required="required"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
        :autocomplete="autocomplete"
        :placeholder="placeholder || ' '"
        :class="inputClasses"
        :style="inputStyle"
        v-overflow-title
        @input="onInput"
        @blur="onBlur"
        @focus="emit('focus', $event)"
      />

      <span v-if="hasPrefix" ref="prefixEl" aria-hidden="true" :class="[affixClasses, leadingIcon ? 'start-12' : 'start-4']">{{ prefix }}</span>
      <span v-if="hasSuffix" ref="suffixEl" aria-hidden="true" :class="[affixClasses, rightInset]">{{ suffix }}</span>

      <label v-if="!labelAbove" :for="id" :class="labelClasses">
        {{ label }}<span v-if="required" class="text-error">&nbsp;*</span>
      </label>

      <div v-if="$slots.trailing" class="absolute end-2 top-1/2 -translate-y-1/2">
        <slot name="trailing" />
      </div>
      <button
        :aria-label="locale.clear"
        v-else-if="showClear"
        type="button"
        class="absolute end-3 top-1/2 -translate-y-1/2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
        @click="cancelDebounce(); emit('update:modelValue', '')"
      >
        <MIcon name="close" :size="18" />
      </button>
    </div>

    <p v-if="errorMessage" :id="messageId" role="alert" class="px-4 text-body-small text-error">{{ errorMessage }}</p>
    <p v-else-if="hint" :id="messageId" class="px-4 text-body-small text-on-surface-variant">{{ hint }}</p>
  </div>
</template>

<style>
/*
 * The placeholder's fade (Compose's placeholderOpacity): in on SlowEffects (~230ms) when an empty field takes focus,
 * out on FastEffects (~110ms). Browsers don't transition ::placeholder itself, so a registered number on the input
 * is what animates, and the placeholder (which inherits it) mixes its color with it.
 */
@property --m3-field-ph {
  syntax: '<number>';
  inherits: true;
  initial-value: 0;
}
.m3-field-ph {
  --m3-field-ph: 0;
  transition: --m3-field-ph 110ms ease-out;
}
.m3-field-ph:focus {
  --m3-field-ph: 1;
  transition-duration: 230ms;
}
.m3-field-ph::placeholder {
  color: color-mix(in srgb, var(--color-on-surface-variant) calc(var(--m3-field-ph) * 100%), transparent);
}
</style>
