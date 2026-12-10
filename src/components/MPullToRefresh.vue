<script setup lang="ts">
/**
 * Wraps its own scrollable container and fires a refresh event when the user pulls past a threshold at the very
 * top of the scroll. A port of Compose's `PullToRefreshBox`: the pull, its tension past the threshold, the
 * indicator's slide and its looks follow androidx `pulltorefresh/PullToRefresh.kt` and its samples.
 *
 * @slot default The scrollable content. A pull starts only when it's scrolled to the top; otherwise touch
 *   scrolls it normally
 * @slot indicator Your own indicator in place of the built-in one (Compose's `IndicatorBox` with custom
 *   content): it slides down with the pull like the default one, with no container of its own. Gets
 *   `{ progress, refreshing }`: `progress` is the pull as a fraction of the threshold (0 at rest, 1 at the
 *   threshold and while refreshing, up to 2 when pulled further)
 * @event refresh Emitted when the user drags past threshold and releases. Set refreshing to true in the
 *   handler, then back to false once the fetch resolves.
 */
import { ref, shallowRef, watch, nextTick, onMounted, onBeforeUnmount, onActivated, defineComponent, h, useSlots } from "vue";
import MLoadingIndicator from "./MLoadingIndicator.vue";
import MCircleProgressBar from "./MCircleProgressBar.vue";
import MProgressBar from "./MProgressBar.vue";
import { useSpring, DEFAULT_EFFECTS, type SpringSpec } from "../composables/_useSpring";
import { cubicBezier } from "../composables/motion";

const props = withDefaults(
  defineProps<{
    /**
     * Controlled loading state — set it to true in your @refresh handler and back to false once the fetch
     * resolves; the indicator settles and releases accordingly, same pattern as MInfiniteScroll's loading prop.
     * If it's still false once the handler has run, the indicator goes back up (as in Compose)
     */
    refreshing?: boolean;
    /** Disables the pull gesture */
    disabled?: boolean;
    /**
     * How far the indicator has to come down, in px, for a release to refresh (Compose's `PositionalThreshold`,
     * 80dp). The finger travels twice that: the pull is halved (Compose's `DragMultiplier`, 0.5)
     */
    threshold?: number;
    /**
     * The indicator. `loading`: the M3 Expressive contained loading indicator, morphing with the pull
     * (`PullToRefreshDefaults.LoadingIndicator`). `arrow`: the baseline one, a raised circle with an arc and an
     * arrow that grow and turn with the pull, then a spinner (`PullToRefreshDefaults.Indicator`). `scale`: the
     * same, also growing from nothing as it comes down (Compose's scaling sample). `linear`: a progress bar
     * across the top that fills with the pull, indeterminate while refreshing (Compose's linear sample)
     */
    variant?: "loading" | "arrow" | "scale" | "linear";
    /**
     * Indicator size in px. Default 48 for `loading` (LoadingIndicatorDefaults.ContainerWidth/Height), 40 for
     * `arrow`/`scale` (the circle; the arc inside stays 16)
     */
    size?: number;
    /**
     * Indicator color. `loading`: the contained indicator's role (primary: primary-container circle,
     * on-primary-container shape); `arrow`/`scale`: the arc, arrow and spinner (default on-surface-variant);
     * `linear`: the bar (default primary)
     */
    color?: "primary" | "secondary" | "tertiary" | "error";
    /**
     * Where the indicator rests at the threshold and while refreshing: its bottom edge this many px below the
     * top (Compose's `IndicatorMaxDistance`, 80dp)
     */
    maxDistance?: number;
  }>(),
  { refreshing: false, disabled: false, threshold: 80, variant: "loading", maxDistance: 80 },
);

const emit = defineEmits<{ refresh: [] }>();
const slots = useSlots();

// PullToRefresh.kt: the finger's travel is halved (DragMultiplier); past the threshold the indicator follows
// with a tension that eases off, at most one more threshold (overshoot capped at 200%, × (t − t²/4)).
const DRAG_MULTIPLIER = 0.5;
// PullToRefreshStateImpl animates with Animatable's default spring: DampingRatioNoBouncy, StiffnessMedium
const SETTLE_SPRING: SpringSpec = { dampingRatio: 1, stiffness: 1500 };
// The scaling sample maps the pull through LinearOutSlowInEasing
const linearOutSlowIn = cubicBezier(0, 0, 0.2, 1);

const scrollEl = ref<HTMLElement | null>(null);
const indicatorEl = ref<HTMLElement | null>(null);
const isPulling = ref(false);

let pointerId: number | null = null;
let startY = 0;
let pulling = false;
// Finger travel past the start (Compose's distancePulled)
let distancePulled = 0;

/** Compose's verticalOffset / threshold: 0 at rest, 1 at the threshold, up to 2 */
function fractionFor(pulled: number) {
  const t = props.threshold;
  const adjusted = pulled * DRAG_MULTIPLIER;
  if (adjusted <= t) return adjusted / t;
  const linear = Math.min(2, Math.max(0, adjusted / t - 1));
  return 1 + linear - (linear * linear) / 4;
}

// The pull as a fraction (Compose's distanceFraction). `targetFraction` is where it's going; the spring follows it
// (snapping while a finger drives it) and writes `fraction`, which only <Live> below reads, so a pull never
// re-renders this component or the slot's content.
const targetFraction = ref(props.refreshing ? 1 : 0);
const fraction = shallowRef(targetFraction.value);

function boxSize() {
  return props.size ?? (props.variant === "loading" ? 48 : 40);
}

// The indicator box is written straight to the DOM, never bound in the template (a reactive :style is re-asserted
// on every render of this component, see CLAUDE.md). IndicatorBox: translationY = distanceFraction × maxDistance −
// height, clipped at the top by the container; the scaling sample scales it around its resting center; the arrow's
// circle gets Elevation (Level2) once it shows.
function writeBox(f: number) {
  const el = indicatorEl.value;
  if (!el) return;
  const custom = !!slots.indicator;
  let transform = `translateY(calc(${(f * props.maxDistance).toFixed(2)}px - 100%))`;
  if (props.variant === "scale" && !custom) {
    const s = props.refreshing ? 1 : linearOutSlowIn(Math.min(1, Math.max(0, f)));
    transform = `scale(${s.toFixed(4)}) ${transform}`;
  }
  el.style.transform = transform;
  const size = custom ? "" : `${boxSize()}px`;
  el.style.width = size;
  el.style.height = size;
  const raised = !custom && (props.variant === "arrow" || props.variant === "scale");
  el.style.boxShadow = raised && (f > 0 || props.refreshing) ? "var(--shadow-elevation-2)" : "none";
}

// In percent, so the spring's settle threshold (0.05) is fine enough
const settle = useSpring(
  () => [targetFraction.value * 100],
  ([v]) => {
    fraction.value = v! / 100;
    writeBox(fraction.value);
  },
  SETTLE_SPRING,
);

function moveTo(f: number, animate: boolean) {
  targetFraction.value = f;
  if (!animate) settle.snap();
}

// Crossfade between the pull's look and the refreshing one (Compose: Crossfade on isRefreshing, DefaultEffects)
const xfade = shallowRef(props.refreshing ? 1 : 0);
useSpring(() => [props.refreshing ? 100 : 0], ([v]) => { xfade.value = v! / 100 }, DEFAULT_EFFECTS);
// The arrow's alpha: MinAlpha 0.3 until the pull reaches the threshold, then MaxAlpha 1 (DefaultEffects)
const arrowAlpha = shallowRef(0.3);
useSpring(() => [fraction.value >= 1 ? 100 : 30], ([v]) => { arrowAlpha.value = v! / 100 }, DEFAULT_EFFECTS);

// CircularArrowProgressIndicator (PullToRefresh.kt): StrokeWidth 2.5dp, ArcRadius 5.5dp, SpinnerSize 16dp,
// ArrowWidth 10dp, ArrowHeight 5dp, MaxProgressArc 0.8; values from SwipeRefreshLayout
const STROKE = 2.5;
const ARC_RADIUS = 5.5;
const SPINNER = 16;
const ARROW_W = 10;
const ARROW_H = 5;
const MAX_ARC = 0.8;

function arrowShapes(p: number) {
  // ArrowValues(progress): discard the first 40% of the pull, scale the rest to 0–1; past the threshold the
  // tension turns it further
  const adjusted = (Math.max(Math.min(1, p) - 0.4, 0) * 5) / 3;
  const linear = Math.min(2, Math.max(0, Math.abs(p) - 1));
  const tension = linear - (linear * linear) / 4;
  const rotation = (-0.25 + 0.4 * adjusted + tension) * 0.5;
  const start = rotation * 360;
  const end = (rotation + adjusted * MAX_ARC) * 360;
  const scale = Math.min(1, adjusted);
  const c = SPINNER / 2;
  const r = ARC_RADIUS + STROKE / 2;
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(c + r * Math.cos(a)).toFixed(3)} ${(c + r * Math.sin(a)).toFixed(3)}`;
  };
  const sweep = end - start;
  const arc = sweep > 0.01 ? `M ${at(start)} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(end)}` : "";
  const w = ARROW_W * scale;
  const x0 = r + c - w / 2;
  const y0 = c - STROKE;
  const arrow = scale > 0 ? `M ${x0.toFixed(3)} ${y0} L ${(x0 + w / 2).toFixed(3)} ${(y0 + ARROW_H * scale).toFixed(3)} L ${(x0 + w).toFixed(3)} ${y0}` : "";
  // Compose rotates the canvas by `rotation` taken as degrees (a fraction of a turn, so barely anything: kept as
  // is) and the arrow by endAngle minus the stroke width in px
  return { arc, arrow, rotate: rotation, arrowRotate: end - STROKE };
}

const LAYER = { position: "absolute", inset: "0", display: "flex", alignItems: "center", justifyContent: "center" } as const;

// Everything that changes with each frame of the pull renders here, in a component of its own, so only it
// re-renders while the finger moves.
const Live = defineComponent({
  name: "MPullToRefreshLive",
  setup() {
    return () => {
      const f = fraction.value;
      const x = xfade.value;
      if (slots.indicator) return slots.indicator({ progress: f, refreshing: props.refreshing });
      if (props.variant === "linear") {
        if (!(f > 0 || props.refreshing)) return null;
        return props.refreshing
          ? h(MProgressBar, { variant: "linear", indeterminate: true, color: props.color })
          : h(MProgressBar, { variant: "linear", value: Math.min(1, f) * 100, color: props.color });
      }
      const pull = x < 1 && f > 0;
      const busy = props.refreshing || x > 0;
      if (props.variant === "loading") {
        const size = boxSize();
        return [
          // The pull's progress morphs the shape (coerced to 0–1); past the threshold the whole indicator turns,
          // -(progress − 1) × 180°. Nothing is drawn at rest
          pull
            ? h("div", {
                key: "pull",
                style: { ...LAYER, opacity: 1 - x, transform: f > 1 ? `rotate(${(-(f - 1) * 180).toFixed(2)}deg)` : undefined },
              }, h(MLoadingIndicator, { contained: true, size, color: props.color, progress: Math.min(1, f), animateProgress: false }))
            : null,
          busy ? h("div", { key: "busy", style: { ...LAYER, opacity: x } }, h(MLoadingIndicator, { contained: true, size, color: props.color })) : null,
        ];
      }
      const color = props.color ? `var(--color-${props.color})` : "var(--color-on-surface-variant)";
      const shapes = arrowShapes(f);
      const alpha = arrowAlpha.value;
      return [
        pull
          ? h("div", { key: "pull", style: { ...LAYER, opacity: 1 - x } }, h(
              "svg",
              {
                width: SPINNER,
                height: SPINNER,
                viewBox: `0 0 ${SPINNER} ${SPINNER}`,
                overflow: "visible",
                fill: "none",
                stroke: color,
                "stroke-width": STROKE,
                role: "progressbar",
                "aria-valuemin": 0,
                "aria-valuemax": 100,
                "aria-valuenow": Math.round(Math.min(1, f) * 100),
                "data-ptr-arrow": "",
              },
              h("g", { transform: `rotate(${shapes.rotate.toFixed(3)} 8 8)` }, [
                h("path", { d: shapes.arc, opacity: alpha }),
                h("path", { d: shapes.arrow, opacity: alpha, transform: `rotate(${shapes.arrowRotate.toFixed(3)} 8 8)` }),
              ]),
            ))
          : null,
        busy
          ? h("div", { key: "busy", style: { ...LAYER, opacity: x } }, h(MCircleProgressBar, {
              variant: "circle",
              indeterminate: true,
              size: SPINNER,
              thickness: STROKE,
              color,
              trackColor: "transparent",
            }))
          : null,
      ];
    };
  },
});

function canStart() {
  return !props.disabled && !props.refreshing && !!scrollEl.value && scrollEl.value.scrollTop <= 0;
}

// While a pull can start, the scroller only allows the finger moving up (pan-down): a touch-action that lets the
// browser pan along the pull makes Chrome deliver it at 60Hz on a 120Hz phone, as a possible scroll waiting on
// our touchmove listener (see CLAUDE.md). Scrolled, refreshing or disabled, it pans both ways. Browsers without
// directional pan values (Safari) keep pan-y.
function updateTouchAction() {
  const el = scrollEl.value;
  if (!el) return;
  const directional = typeof CSS !== "undefined" && !!CSS.supports?.("touch-action", "pan-down");
  const action = canStart() && directional ? "pan-down" : "pan-y";
  if (el.style.touchAction !== action) el.style.touchAction = action;
}

function beginPull(y: number) {
  startY = y;
  pulling = true;
  distancePulled = 0;
}

// Returns true when the move is part of a pull (caller should block native scrolling).
function movePull(y: number): boolean {
  const raw = y - startY;
  if (raw <= 0) {
    distancePulled = 0;
    moveTo(0, false);
    return false;
  }
  if (!isPulling.value) isPulling.value = true;
  distancePulled = raw;
  moveTo(fractionFor(raw), false);
  return true;
}

function finishPull() {
  if (!pulling) return;
  pulling = false;
  isPulling.value = false;
  const triggered = distancePulled * DRAG_MULTIPLIER > props.threshold;
  distancePulled = 0;
  if (triggered) {
    emit("refresh");
    // Like Compose, wait for a `refreshing` set by the handler before deciding: once it's true the watcher below
    // has already sent the indicator to the threshold; still false, there's no refresh to show
    nextTick(() => {
      if (!props.refreshing) moveTo(0, true);
    });
  } else {
    moveTo(0, true);
  }
  updateTouchAction();
}

// Mouse/pen: pointer events. Touch is handled separately below — a touch's
// `touch-action` is resolved by the browser when the finger lands, before any
// pointerdown handler runs, so it can't be switched to `none` mid-gesture: the
// browser starts a native pan and fires pointercancel, snapping the indicator
// back. The only reliable way to own a touch drag is a non-passive touchmove
// that calls preventDefault().
//
// The pointer is only captured once the mouse has dragged down a few pixels. Capturing on
// pointerdown retargets pointerup to the scroller, so the browser fires the click there and
// a plain click on an item at the top of the list never reached the item.
const POINTER_SLOP = 4;
let pointerClaimed = false;

function onPointerDown(e: PointerEvent) {
  if (e.pointerType === "touch" || e.button !== 0 || !canStart()) return;
  pointerId = e.pointerId;
  pointerClaimed = false;
  beginPull(e.clientY);
}

function onPointerMove(e: PointerEvent) {
  if (!pulling || e.pointerId !== pointerId) return;
  if (!pointerClaimed) {
    if (e.clientY - startY < POINTER_SLOP) return;
    pointerClaimed = true;
    scrollEl.value!.setPointerCapture(e.pointerId);
  }
  movePull(e.clientY);
}

function onPointerEnd(e: PointerEvent) {
  if (!pulling || e.pointerId !== pointerId) return;
  pointerId = null;
  if (scrollEl.value?.hasPointerCapture(e.pointerId)) scrollEl.value.releasePointerCapture(e.pointerId);
  finishPull();
}

let touchId: number | null = null;
// Whether this touch gesture has been claimed as a pull (vs. a normal scroll).
let touchClaimed = false;

function onTouchStart(e: TouchEvent) {
  if (e.touches.length !== 1 || !canStart()) return;
  const t = e.touches[0]!;
  touchId = t.identifier;
  touchClaimed = false;
  beginPull(t.clientY);
}

function onTouchMove(e: TouchEvent) {
  if (!pulling || touchId === null) return;
  const t = Array.from(e.changedTouches).find((x) => x.identifier === touchId);
  if (!t) return;
  if (!touchClaimed) {
    // First move decides: dragging up (or the list has scrolled since touchstart)
    // is a normal scroll — let the browser have the rest of the gesture.
    if (t.clientY <= startY || (scrollEl.value?.scrollTop ?? 0) > 0) {
      if (t.clientY < startY) {
        pulling = false;
        touchId = null;
      }
      return;
    }
    touchClaimed = true;
  }
  // Once claimed, keep blocking native scroll for the whole gesture (even if the
  // finger moves back up) — browsers don't reliably hand a prevented gesture back.
  if (e.cancelable) e.preventDefault();
  movePull(t.clientY);
}

function onTouchEnd(e: TouchEvent) {
  if (touchId === null) return;
  if (!Array.from(e.changedTouches).some((x) => x.identifier === touchId)) return;
  touchId = null;
  touchClaimed = false;
  finishPull();
}

// Brings the indicator to the threshold when a refresh starts (from a pull or set programmatically) and back up
// once the caller clears `refreshing` (Compose's animateToThreshold / animateToHidden).
watch(
  () => props.refreshing,
  (refreshing) => {
    moveTo(refreshing ? 1 : 0, true);
    writeBox(fraction.value);
    updateTouchAction();
  },
);
watch(() => props.disabled, updateTouchAction);
// Another variant can swap the box (linear has none) or change its size and look
watch(() => [props.variant, props.size, props.maxDistance], () => writeBox(fraction.value), { flush: "post" });

onMounted(() => {
  writeBox(fraction.value);
  const el = scrollEl.value;
  if (!el) return;
  el.addEventListener("touchstart", onTouchStart, { passive: true });
  // Must be non-passive: preventDefault() here is what stops the native scroll.
  el.addEventListener("touchmove", onTouchMove, { passive: false });
  el.addEventListener("touchend", onTouchEnd);
  el.addEventListener("scroll", updateTouchAction, { passive: true });
  el.addEventListener("scroll", rememberScroll, { passive: true });
  updateTouchAction();
  el.addEventListener("touchcancel", onTouchEnd);
});
// Inside a <KeepAlive>, the browser forgets a detached element's scroll position (and reads 0 once it's detached),
// so remember the last one from the scroll events and put it back when the view comes back.
let lastScrollTop = 0;
function rememberScroll() {
  lastScrollTop = scrollEl.value?.scrollTop ?? 0;
}
onActivated(() => {
  if (lastScrollTop && scrollEl.value) scrollEl.value.scrollTop = lastScrollTop;
});

defineExpose({
  /** The element that scrolls the slot's content */
  scrollEl,
  /** Scrolls the content, like `Element.scrollTo()` (e.g. `{ top: 0, behavior: 'smooth' }`) */
  scrollTo: (options: ScrollToOptions) => scrollEl.value?.scrollTo(options),
});

onBeforeUnmount(() => {
  pulling = false;
  const el = scrollEl.value;
  if (!el) return;
  el.removeEventListener("touchstart", onTouchStart);
  el.removeEventListener("touchmove", onTouchMove);
  el.removeEventListener("touchend", onTouchEnd);
  el.removeEventListener("scroll", updateTouchAction);
  el.removeEventListener("scroll", rememberScroll);
  el.removeEventListener("touchcancel", onTouchEnd);
});
</script>

<template>
  <div class="relative overflow-hidden">
    <div v-if="variant === 'linear' && !$slots.indicator" class="pointer-events-none absolute inset-x-0 top-0 z-10" data-ptr-linear>
      <Live />
    </div>
    <div v-else class="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center">
      <!-- transform, size and shadow are written by writeBox(), never bound here -->
      <div
        ref="indicatorEl"
        class="relative flex items-center justify-center"
        :class="!$slots.indicator && (variant === 'arrow' || variant === 'scale') ? 'rounded-full bg-surface-container-high' : undefined"
        data-ptr-indicator
      >
        <Live />
      </div>
    </div>

    <div
      ref="scrollEl"
      class="h-full overflow-y-auto overscroll-y-contain"
      :class="{ 'select-none': isPulling }"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
    >
      <slot />
    </div>
  </div>
</template>
