<script setup lang="ts">
import { globalDefault } from '../composables/_useDefaults'
/**
 * The standard single- or multi-line text input, filled or outlined, with floating label.
 *
 * Your `class`, `style` and `data-*` go on the field's box; every other attribute (`id`, `inputmode`, `enterkeyhint`,
 * `maxlength`, `pattern`, `readonly`, `aria-*`, native listeners like `@keydown`) goes on the `<input>` (or
 * `<textarea>`).
 *
 * @slot trailing Custom trailing content (e.g. an icon button) — replaces the built-in clear button (and a
 *   password field's reveal toggle) when present
 * @event update:modelValue Emitted on every keystroke — powers v-model
 * @event debounced Emitted debounce ms after the user stops typing (only when debounce > 0)
 * @event blur Emitted when the field loses focus (wire vee-validate's `handleBlur` / Vuelidate's `$touch` here)
 * @event focus Emitted when the field gains focus
 * @event update:passwordVisible Emitted when the reveal toggle shows or hides the password (v-model:password-visible)
 * @slot leading Any content in the leading icon's place, instead of `leading-icon` (Compose's `leadingIcon` composable): an
 *   avatar, an icon button, a flag. A box at least 48dp wide where the icon sits; wider content moves the text past it
 */
import { computed, nextTick, onUnmounted, ref, useId, useSlots, watch } from "vue";
import MIcon from "./MIcon.vue";
import MIconButton from "./MIconButton.vue";
import MTooltip from "./MTooltip.vue";
import MFieldShell from "./_MFieldShell.vue";
import { useAutoGrow } from "../composables/useAutoGrow";
import { useDebounce } from "../composables/useDebounce";
import { useLocale } from '../composables/useLocale'
import { useFieldValidation } from '../composables/_useFieldValidation'
import type { ValidateOn, ValidationRule } from '../composables/validation'
import { useSplitAttrs } from '../composables/_splitAttrs'
import { FIELD_ICON_BOX, FIELD_SLOT_BOX, FIELD_TRAILING, vOverflowTitle, type FieldEndInset, type FieldLabelAlignProps } from '../composables/_fieldLayout'
import { REVEAL_DURATION, applyShownEdit, isSingleGlyph, maskText } from '../composables/_secureText'

defineOptions({ inheritAttrs: false })

const locale = useLocale()
const props = withDefaults(
  defineProps<FieldLabelAlignProps & {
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
    /**
     * With `type="password"`: a trailing eye button that shows and hides the password (Compose's SecureTextField
     * sample, with its "Show password"/"Hide password" tooltip). Takes the clear button's place
     */
    revealable?: boolean;
    /** With `type="password"`: the password shown as plain text (v-model:password-visible; TextObfuscationMode.Visible) */
    passwordVisible?: boolean;
    /**
     * With `type="password"`, how hidden text looks (Compose's TextObfuscationMode): `'hidden'` (the browser's own
     * password input) or `'reveal-last-typed'`, which shows each character typed for 1.5s before it turns into a
     * dot. The latter is an approximation: the field is then a text input showing bullets, so a browser's password
     * manager may not offer to save or fill it. Single-line fields only
     */
    obfuscation?: "hidden" | "reveal-last-typed";
  }>(),
  {
    tonal: () => globalDefault('MTextField', 'tonal', false),
    type: "text",
    variant: "filled",
    rows: 3,
    clearable: false,
    debounce: 0,
    density: "default",
    passwordVisible: undefined,
    obfuscation: "hidden",
  },
);

const emit = defineEmits<{ "update:modelValue": [string]; debounced: [string]; blur: [FocusEvent]; focus: [FocusEvent]; "update:passwordVisible": [boolean] }>();

const { rootAttrs, inputAttrs, attrId } = useSplitAttrs();
const autoId = useId();
const id = computed(() => attrId() ?? autoId);
const slots = useSlots();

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
const hasMessage = computed(() => !!(errorMessage.value || props.hint))

function onBlur(event: FocusEvent) {
  validation.onBlur();
  emit("blur", event);
}
useAutoGrow(() => (props.multiline && props.autoGrow ? textareaEl.value : null), {
  minRows: () => props.rows,
  maxRows: () => props.maxRows,
  value: () => props.modelValue,
});

// Password fields (Compose's SecureTextField): a reveal toggle, and how the hidden text is drawn
const isPassword = computed(() => props.type === "password" && !props.multiline);
const localVisible = ref(false);
const pwVisible = computed(() => props.passwordVisible ?? localVisible.value);
function togglePassword() {
  const v = !pwVisible.value;
  localVisible.value = v;
  emit("update:passwordVisible", v);
}
const showReveal = computed(() => isPassword.value && props.revealable);
const inputType = computed(() => (isPassword.value && (pwVisible.value || revealMode.value) ? "text" : props.type));
// SecureTextField turns autocorrect off (KeyboardOptions); a password shown as text shouldn't be spell-checked either
const secureTextAttrs = computed(() => (isPassword.value && inputType.value === "text" ? ({ autocapitalize: "off", autocorrect: "off", spellcheck: "false" } as Record<string, string>) : {}));

// Reveal-last-typed (see _secureText.ts): the input shows `shown`, the model holds the real text
const revealMode = computed(() => isPassword.value && !pwVisible.value && props.obfuscation === "reveal-last-typed");
const shown = ref("");
let composing = false;
let revealTimer: ReturnType<typeof setTimeout> | undefined;
function writeShown(el: HTMLInputElement, text: string) {
  shown.value = text;
  if (el.value === text) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  el.value = text;
  if (start != null && document.activeElement === el) el.setSelectionRange(start, end ?? start);
}
watch([revealMode, () => props.modelValue], () => {
  if (!revealMode.value) return;
  const real = String(props.modelValue ?? "");
  // Our own emit coming back: the shown text already matches it
  if (shown.value.length === real.length && shown.value.split("").every((c, i) => c === "•" || c === real[i])) return;
  clearTimeout(revealTimer);
  shown.value = maskText(real);
}, { immediate: true });
function onSecureInput(el: HTMLInputElement) {
  const { real, inserted } = applyShownEdit(shown.value, String(props.modelValue ?? ""), el.value, el.selectionStart);
  shown.value = el.value;
  emit("update:modelValue", real);
  if (props.debounce > 0) emitDebounced(real);
  if (composing) return;
  clearTimeout(revealTimer);
  const typed = real.slice(inserted.start, inserted.end);
  const reveal = isSingleGlyph(typed) ? inserted : null;
  writeShown(el, maskText(real, reveal));
  if (reveal) {
    revealTimer = setTimeout(() => {
      if (revealMode.value) writeShown(el, maskText(String(props.modelValue ?? "")));
    }, REVEAL_DURATION);
  }
}
function onCompositionEnd(event: CompositionEvent) {
  composing = false;
  if (revealMode.value) nextTick(() => {
    const el = event.target as HTMLInputElement;
    if (el.value !== maskText(String(props.modelValue ?? ""))) writeShown(el, maskText(String(props.modelValue ?? "")));
  });
}
onUnmounted(() => clearTimeout(revealTimer));

const showClear = computed(() => props.clearable && !showReveal.value && String(props.modelValue).length > 0 && !isDisabled.value)

// The label and the text both stop before a trailing button (the #trailing slot, the clear button or the reveal toggle)
const rightInset = computed<FieldEndInset>(() => (slots.trailing || props.clearable || showReveal.value ? "end-13" : "end-4"));

// The input's own look; the box (padding, border, shape), the label and the affixes come from _MFieldShell
const inputClasses = computed(() => [
  "peer block w-full text-body-large text-on-surface outline-none",
  "transition-[border-color,box-shadow] duration-150",
  "disabled:cursor-not-allowed disabled:text-on-surface/38",
  hasError.value ? "caret-error" : "caret-primary",
  props.multiline
    ? (props.autoGrow ? "resize-none min-h-[56px]" : "resize-y min-h-[56px]")
    : props.density === "compact" ? "h-10" : props.density === "comfortable" ? "h-12" : "h-14",
]);
// Multiline filled: the label's 24px band is a transparent top border rather than padding, so text scrolled up is
// clipped below the label (at the padding box) instead of running behind it; the background still fills it
const shellPadding = computed(() => (props.multiline ? { filled: "border-t-24 border-t-transparent pb-2", outlined: "py-4" } : undefined));

// Ours (the message below the field) plus any the consumer passed
function describedBy() {
  return [errorMessage.value || props.hint ? messageId : '', inputAttrs()['aria-describedby']].filter(Boolean).join(' ') || undefined;
}

function onInput(event: Event) {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement;
  if (revealMode.value && target instanceof HTMLInputElement) return onSecureInput(target);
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
  <MFieldShell
    v-bind="rootAttrs()"
    :variant="variant"
    :tonal="tonal"
    :label-position="labelPosition"
    :label-always-minimized="labelAlwaysMinimized"
    :label-alignment="labelAlignment"
    :label-expanded-alignment="labelExpandedAlignment"
    :label="label"
    :required="required"
    :input-id="id"
    :leading-icon="leadingIcon"
    :leading-icon-filled="leadingIconFilled"
    :disabled="isDisabled"
    :error="hasError"
    :density="density"
    :multiline="multiline"
    :right-inset="rightInset"
    :field-bg="fieldBg"
    :prefix="prefix"
    :suffix="suffix"
    :placeholder="!!placeholder"
    :has-message="hasMessage"
    :padding="shellPadding"
  >
    <template #default="{ boxClass, boxStyle, placeholderClass }">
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
        :class="[inputClasses, boxClass, placeholderClass]"
        :style="boxStyle"
        @input="onInput"
        @blur="onBlur"
        @focus="emit('focus', $event)"
      />
      <input
        v-else
        ref="inputOnlyEl"
        v-bind="{ ...inputAttrs(), ...secureTextAttrs }"
        :id="id"
        :type="inputType"
        :value="revealMode ? shown : modelValue"
        :name="name"
        :disabled="isDisabled"
        :required="required"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
        :autocomplete="autocomplete"
        :placeholder="placeholder || ' '"
        :class="[inputClasses, boxClass, placeholderClass]"
        :style="boxStyle"
        v-overflow-title
        @compositionstart="composing = true"
        @compositionend="onCompositionEnd"
        @input="onInput"
        @blur="onBlur"
        @focus="emit('focus', $event)"
      />
    </template>

    <!-- Compose's trailing slot: a box of at least 48dp flush with the end edge, its content centered
         (TextFieldLayout + minimumInteractiveComponentSize); the text stops 4dp before it (end-13) -->
    <template v-if="$slots.leading" #leading><slot name="leading" /></template>
    <template #trailing>
      <div v-if="$slots.trailing" :class="FIELD_TRAILING">
        <div :class="FIELD_SLOT_BOX"><slot name="trailing" /></div>
      </div>
      <div v-else-if="showReveal" :class="FIELD_TRAILING">
        <div :class="FIELD_SLOT_BOX">
          <MTooltip :text="pwVisible ? locale.hidePassword : locale.showPassword">
            <MIconButton
              :icon="pwVisible ? 'visibility_off' : 'visibility'"
              icon-filled
              :label="pwVisible ? locale.hidePassword : locale.showPassword"
              :disabled="isDisabled"
              @click="togglePassword"
            />
          </MTooltip>
        </div>
      </div>
      <div v-else-if="showClear" :class="FIELD_TRAILING">
        <span :class="FIELD_ICON_BOX">
          <button
            :aria-label="locale.clear"
            type="button"
            class="pointer-events-auto flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-on-surface/8 hover:text-on-surface"
            @click="cancelDebounce(); emit('update:modelValue', '')"
          >
            <MIcon name="close" :size="18" />
          </button>
        </span>
      </div>
    </template>

    <template #after>
      <p v-if="errorMessage" :id="messageId" role="alert" class="px-4 text-body-small text-error">{{ errorMessage }}</p>
      <p v-else-if="hint" :id="messageId" class="px-4 text-body-small text-on-surface-variant">{{ hint }}</p>
    </template>
  </MFieldShell>
</template>
