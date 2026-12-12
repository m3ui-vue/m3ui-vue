<script setup lang="ts">
/**
 * A checkbox with checked, indeterminate, and disabled states, and 4 semantic color options.
 *
 * Your `class`, `style` and `data-*` go on the root `<label>`; every other attribute (`id`, `name`, `aria-*`, native
 * listeners) goes on the native `<input>`.
 *
 * @slot default Custom label content — overrides the label prop when provided
 * @event update:modelValue Emitted with the new checked state.
 * @event blur Emitted when the checkbox loses focus
 */
import { MIN_INTERACTIVE, TOUCH_TARGET, minInteractiveVars } from '../composables/_touchTarget'
import { vRipple } from '../directives/vRipple'
import { computed, onUnmounted, ref, useSlots, watch } from "vue";
import { DEFAULT_SPATIAL, useSpring } from "../composables/_useSpring";
import { useSplitAttrs } from '../composables/_splitAttrs'
import { useFieldValidation } from "../composables/_useFieldValidation";
import type { ValidateOn, ValidationRule } from "../composables/validation";

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    /** Checked state (v-model) */
    modelValue: boolean;
    /** Indeterminate state */
    indeterminate?: boolean;
    /** Disables the checkbox */
    disabled?: boolean;
    /** Label text — overridden by the default slot when present */
    label?: string;
    /** Supporting text under the label (M3 list-style two-line control); screen readers read it as the description */
    description?: string;
    /** Checked/indeterminate color */
    color?: "primary" | "secondary" | "tertiary" | "error";
    /** Accessible name for the input when there's no visible label (e.g. a list row's checkbox). */
    ariaLabel?: string;
    /** Error state. A string is also the message */
    error?: boolean | string;
    /** Error message shown when `error` is true */
    errorLabel?: string;
    /** Must be ticked, inside an `MForm` or with `rules` */
    required?: boolean;
    /** Validation rules (functions or a Standard Schema); see `MForm` */
    rules?: ValidationRule | ValidationRule[];
    /** When the rules are checked and shown: on leaving it (default), on change, or only on submit */
    validateOn?: ValidateOn;
    /** Wait this long (ms) after the value stops changing before re-checking (one request for an async rule, not one per key). Defaults to its `MForm`'s */
    validateDebounce?: number;
    /** The key of this field in its `MForm` */
    name?: string;
    /**
     * The checkmark's line ends: `square` (Compose's default checkmark stroke) or `round`, with round joins too
     * (Compose's `checkmarkStroke = Stroke(cap = StrokeCap.Round, join = StrokeJoin.Round)`, CheckboxRoundedStrokesSample)
     */
    strokeCap?: "square" | "round";
    /**
     * Width of the box's outline in px (Compose's `outlineStroke`, `CheckboxDefaults.StrokeWidth` = 2dp by default;
     * like Compose, only its width applies to the rounded box)
     */
    outlineWidth?: number;
    /** Width of the checkmark (and the indeterminate dash) in px (Compose's `checkmarkStroke` width, `CheckboxDefaults.StrokeWidth` = 2dp by default) */
    checkmarkWidth?: number;
  }>(),
  { indeterminate: false, disabled: false, color: "primary", outlineWidth: 2, checkmarkWidth: 2 },
);

const emit = defineEmits<{ "update:modelValue": [boolean]; blur: [FocusEvent] }>();

const inputEl = ref<HTMLInputElement | null>(null);
// The press ripple's layer: the 40dp circle around the control (Compose: an unbounded ripple, radius 20dp)
const rippleEl = ref<HTMLElement | null>(null)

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
  focus: () => { inputEl.value?.focus() },
  el: () => inputEl.value,
  setValue: (v) => emit("update:modelValue", v as boolean),
});
/** Its own `disabled` or its MForm's */
const isDisabled = validation.disabled;
const { hasError, message: errorMessage, messageId } = validation;
const descId = `${messageId}-desc`;

const { rootAttrs, inputAttrs, attrId } = useSplitAttrs()
// Ours (the error message) plus any the consumer passed
function describedBy() {
  return [props.description ? descId : '', errorMessage.value ? messageId : '', inputAttrs()['aria-describedby']].filter(Boolean).join(' ') || undefined
}

// Same 4 named colors + fallback shape as MRadio's checkedColor map. M3's real
// CheckboxTokens only define Primary (SelectedContainerColor) and Error (as an error
// STATE, not a color variant) — secondary/tertiary are a deliberate library extension on
// top of the spec, same status as MSlider's `color`/`icon` props.
const checkedClasses: Record<string, string> = {
  primary: "border-primary bg-primary text-on-primary",
  secondary: "border-secondary bg-secondary text-on-secondary",
  tertiary: "border-tertiary bg-tertiary text-on-tertiary",
  error: "border-error bg-error text-on-error",
};

// Just the fill color, reused for the hover/press state layer's tint below.
const checkedBgClasses: Record<string, string> = {
  primary: "bg-primary",
  secondary: "bg-secondary",
  tertiary: "bg-tertiary",
  error: "bg-error",
};

// CheckboxTokens' error state: Error container / OnError icon when ticked, Error outline when not
const errorCheckedClasses = "border-error bg-error text-on-error";

// The checkmark, drawn as Checkbox.kt's drawCheck: a path from the left point through the cross to the right one
// (fractions of the box), traced to `checkFraction` and pulled flat into the indeterminate dash by
// `crossCenterGravitation`. Both on DefaultSpatial; checking draws it in, unchecking snaps it away 100ms later
// (SnapAnimationDelay) while the colors fade, and from unchecked the dash/check shape snaps before it draws.
const BOX = 18;
const checkPath = ref<SVGPathElement | null>(null);
const state = computed(() => (props.indeterminate ? "ind" : props.modelValue ? "on" : "off"));
// 0–100 so useSpring's settle threshold (0.05) is fine-grained
const fractionTarget = ref(state.value === "off" ? 0 : 100);
const gravityTarget = ref(state.value === "ind" ? 100 : 0);
let fraction = fractionTarget.value;
let gravity = gravityTarget.value;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function drawCheck() {
  const el = checkPath.value;
  if (!el) return;
  const g = gravity / 100;
  const pt = (x: number, y: number) => `${(x * BOX).toFixed(3)} ${(y * BOX).toFixed(3)}`;
  el.setAttribute("d", `M${pt(0.2, 0.5)}L${pt(lerp(0.4, 0.5, g), lerp(0.7, 0.5, g))}L${pt(0.8, lerp(0.3, 0.5, g))}`);
  const f = Math.min(1, Math.max(0, fraction / 100));
  el.style.strokeDashoffset = String(1 - f);
  el.style.visibility = f < 0.005 ? "hidden" : "";
}
const fractionSpring = useSpring(() => [fractionTarget.value], (v) => { fraction = v[0]!; drawCheck(); }, DEFAULT_SPATIAL);
const gravitySpring = useSpring(() => [gravityTarget.value], (v) => { gravity = v[0]!; drawCheck(); }, DEFAULT_SPATIAL);
let offTimer: ReturnType<typeof setTimeout> | undefined;
watch(state, (to, from) => {
  clearTimeout(offTimer);
  if (to === "off") {
    offTimer = setTimeout(() => {
      fractionTarget.value = 0;
      gravityTarget.value = 0;
      fractionSpring.snap();
      gravitySpring.snap();
    }, 100);
    return;
  }
  gravityTarget.value = to === "ind" ? 100 : 0;
  if (from === "off") gravitySpring.snap();
  fractionTarget.value = 100;
});
onUnmounted(() => clearTimeout(offTimer));

defineExpose({
  /** Checks its rules and shows the result; resolves to whether they pass */
  validate: validation.validate,
  /** Hides its validation error (until the next check) */
  resetValidation: validation.resetValidation,
});
// No label, description or message: a standalone checkbox (see the template)
const slots = useSlots()
const alone = computed(() => !props.label && !slots.default && !props.description && !errorMessage.value)
</script>

<template>
  <label v-bind="rootAttrs()"
    v-ripple="{ disabled: isDisabled, layer: () => rippleEl, centered: true }"
    class="group inline-flex gap-2 select-none"
    :class="[isDisabled ? 'cursor-not-allowed' : 'cursor-pointer', errorMessage || description ? 'items-start' : 'items-center']"
  >
    <!--
      CheckboxTokens.StateLayerSize = 40dp (was 48px), StateLayerShape = CornerFull. The
      negative margin cancels the touch target's own overhang past the visible 18px box
      (40-18)/2 = 11px per side, so it doesn't push the label text over.
    -->
    <!-- With a message under the text, the box lines up with the text's first line instead of the middle -->
    <!--
      Alone (no label, description or message), it's Compose's Checkbox with an onCheckedChange, which applies
      Modifier.minimumInteractiveComponentSize(): it takes 48x48 in the layout (MIN_INTERACTIVE, a margin from
      theme.css), the 40px state layer centered in it. With a label it's the toggleable row's Checkbox (no
      onCheckedChange, no minimum): the row is the control.
    -->
    <span
      class="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
      :class="[TOUCH_TARGET, alone ? MIN_INTERACTIVE : '-m-[11px]']"
      :style="alone ? minInteractiveVars(40, 40, { w: 18, h: 18 }) : errorMessage ? { marginTop: '-8px' } : undefined"
    >
      <!--
        Input must stay nested INSIDE this `relative` span (a true sibling of the state-layer
        /focus-ring spans below, satisfying `peer-*`'s sibling-combinator requirement, but not
        hoisted all the way up to be a direct child of <label>): a sr-only, `position: absolute`
        input with no nearby positioned ancestor made the browser's native focus-scroll
        algorithm treat a distant `overflow: hidden` ancestor as the thing to scroll into view
        on click, which — since that ancestor wasn't meant to scroll at all — blew out to its
        max scrollTop and pushed the entire page off-screen. Real bug, found by testing in the
        docs site; MSwitch's input, nested the same way this one now is again, never had it.
      -->
      <input
        v-bind="inputAttrs()"
        type="checkbox"
        class="peer sr-only"
        :checked="modelValue"
        :indeterminate="indeterminate"
        :disabled="isDisabled"
        ref="inputEl"
        :name="name"
        :required="required"
        :aria-label="ariaLabel"
        :aria-invalid="hasError || undefined"
        :aria-describedby="describedBy()"
        @change="emit('update:modelValue', !modelValue)"
        @blur="validation.onBlur(); emit('blur', $event)"
      />
      <!--
        Hover/focus/press state layer (8%/10%/10%), tinted with the checkbox's own indicator color
        (primary/color prop when checked, on-surface when not) — same `before:`-overlay
        spirit as MButton/MCard/MIconButton, just a real sibling span here since the parent
        span is already used for centering/sizing. `group-*` (not a plain `hover:`) so
        hovering anywhere over the row (including the label text) triggers it, not just
        the small 18px glyph itself.
      -->
      <span
        v-if="!isDisabled"
        class="pointer-events-none absolute inset-0 rounded-full opacity-0 transition-opacity duration-150 group-hover:opacity-[0.08] peer-focus-visible:opacity-[0.1] group-active:opacity-[0.1]"
        :class="hasError ? 'bg-error' : modelValue || indeterminate ? checkedBgClasses[color] : 'bg-on-surface'"
      />
      <span
        v-if="!isDisabled"
        ref="rippleEl"
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 rounded-full"
        :class="(hasError ? 'bg-error' : modelValue || indeterminate ? checkedBgClasses[color]! : 'bg-on-surface').replace('bg-', 'text-')"
      />
      <!-- Keyboard-focus ring (FocusIndicatorColor = secondary) around the 18px box, 2px out: around the 40px state
           layer it would run into the label, which starts inside that circle -->
      <span
        v-if="!isDisabled"
        data-m3-inset-ring="off"
        class="pointer-events-none absolute inset-[11px] rounded-[2px] peer-focus-visible:outline-3 peer-focus-visible:outline-solid peer-focus-visible:outline-secondary peer-focus-visible:outline-offset-2"
      />
      <!-- The inset focus ring (createM3UI({ focusRing: 'inset' })): Checkbox.kt's focusRingShape RoundedCornerShape(25)
           on the 40dp state layer box -->
      <span v-if="!isDisabled" data-m3-inset-ring="peer" class="pointer-events-none absolute inset-0 rounded-[25%]" />

      <span
        class="relative inline-flex h-4.5 w-4.5 items-center justify-center rounded-[2px] border-solid transition-colors"
        :style="{ borderWidth: `${outlineWidth}px` }"
        :class="
          isDisabled
            ? (modelValue || indeterminate ? 'border-on-surface/38 bg-on-surface/38 text-surface' : 'border-on-surface/38 text-transparent')
            : hasError
              ? (modelValue || indeterminate ? errorCheckedClasses : 'border-error text-transparent')
              : (modelValue || indeterminate ? checkedClasses[color] : 'border-on-surface-variant text-transparent group-hover:border-on-surface group-active:border-on-surface')
        "
      >
        <!-- The 18px box, border included: the negative inset reaches past the border the span draws -->
        <svg
          class="pointer-events-none absolute"
          :style="{ inset: `-${outlineWidth}px` }"
          :viewBox="`0 0 ${BOX} ${BOX}`"
          fill="none"
          aria-hidden="true"
        >
          <path
            ref="checkPath"
            stroke="currentColor"
            :stroke-width="checkmarkWidth"
            :stroke-linecap="strokeCap === 'round' ? 'round' : 'square'"
            :stroke-linejoin="strokeCap === 'round' ? 'round' : 'miter'"
            pathLength="1"
            stroke-dasharray="1 1"
          />
        </svg>
      </span>
    </span>
    <span v-if="label || $slots.default || description || errorMessage" class="flex flex-col">
      <span
        v-if="label || $slots.default"
        class="text-body-large"
        :class="isDisabled ? 'text-on-surface/38' : 'text-on-surface'"
      >
        <slot>{{ label }}</slot><span v-if="required" class="text-error">&nbsp;*</span>
      </span>
      <span v-if="description" :id="descId" class="text-body-medium text-on-surface-variant">{{ description }}</span>
      <span v-if="errorMessage" :id="messageId" role="alert" class="text-body-small text-error">{{ errorMessage }}</span>
    </span>
  </label>
</template>
