<script setup lang="ts">
/**
 * A circular progress indicator — a smooth arc, or the M3 Expressive wavy ring that fades between a circle and
 * a bumpy wave near the extremes.
 *
 * @slot default Custom content centered inside the ring. When provided, the percentage label is hidden.
 */
import { computed, shallowRef, watch, onMounted, onUnmounted } from "vue";
import { createCircle, createStar, cornerRounding, Morph, type Cubic } from "shape-morph";
import {
  AmplitudeTween, emphasizedDecelerate, progressColors, standardEasing, targetAmplitude, type ProgressAmplitude,
} from "../composables/_progressIndicator";
import { shouldReduceMotion } from "../composables/motion";

const props = withDefaults(
  defineProps<{
    /** Progress 0–100 (omit when indeterminate) */
    value?: number;
    /** Spinning arc — no value needed. The wavy variant spins a wavy arc */
    indeterminate?: boolean;
    /** Ring color: an M3 role or any CSS color */
    color?: "primary" | "secondary" | "tertiary" | "error" | (string & {});
    /**
     * Track color: an M3 role or any CSS color. Default secondary-container for primary (the M3 token), another
     * role's own container, or the ring color at 24% for a CSS color. The flat indeterminate spinner has no track
     * unless you set one (circularIndeterminateTrackColor is transparent)
     */
    trackColor?: string;
    /** wavy: animated bumpy ring that fades to circle near 0% and 100%; circle: smooth arc */
    variant?: "circle" | "wavy";
    /** Label text below the circle, and the progress bar's accessible name */
    label?: string;
    /** Keep `label` as the accessible name only, without showing it */
    hideLabel?: boolean;
    /** Diameter in px. Default 40 (circle, CircularProgressIndicatorTokens.Size) or 48 (wavy, LargeSize) */
    size?: number;
    /** Stroke width of the ring/wave in px (ActiveThickness/TrackThickness: 4dp) */
    thickness?: number;
    /** Space between the ring and the track, in px (TrackActiveSpace: 4dp) */
    gapSize?: number;
    /** wavy: length of one wave along the ring, in px (ActiveWaveWavelength: 15dp); sets how many waves fit */
    wavelength?: number;
    /** wavy: how fast the waves travel back around the ring, in px per second. Default one wavelength per second; 0 stops them */
    waveSpeed?: number;
    /**
     * wavy: wave depth as a fraction (0–1), or a function of the progress (0–1, NaN while indeterminate).
     * Default Compose's: a plain circle up to 10% and from 95%, full waves in between
     */
    amplitude?: ProgressAmplitude;
  }>(),
  {
    color: "primary",
    variant: "wavy",
    thickness: 4,
    gapSize: 4,
    wavelength: 15,
  },
);

const clampedValue = computed(() => Math.min(100, Math.max(0, props.value ?? 0)));
const effectiveSize = computed(() => props.size ?? (props.variant === "wavy" ? 48 : 40));
const colors = computed(() => progressColors(props.color, props.trackColor));
const isWavy = computed(() => props.variant === "wavy");

// ── Indeterminate motion (ProgressIndicator.kt) ───────────────────────────
// A 6000ms cycle: a global rotation of 1080°, plus four 90° steps (each over 300ms, then a hold until the next
// 1500ms mark; the keyframes' EmphasizedDecelerate falls on the hold, so the steps are linear), while the sweep
// grows 10% → 87% over 3000ms (linear) and shrinks back over 3000ms (Standard).
const CYCLE = 6000;
const MIN_SWEEP = 0.1, MAX_SWEEP = 0.87;
function indeterminateSweep(t: number) {
  return t <= CYCLE / 2
    ? MIN_SWEEP + (MAX_SWEEP - MIN_SWEEP) * (t / (CYCLE / 2))
    : MAX_SWEEP + (MIN_SWEEP - MAX_SWEEP) * standardEasing((t - CYCLE / 2) / (CYCLE / 2));
}
function additionalRotation(t: number) {
  const step = Math.min(3, Math.floor(t / 1500));
  const into = t - step * 1500;
  return step * 90 + 90 * Math.min(1, into / 300);
}
// Degrees clockwise from 12 o'clock; the arc starts at 3 o'clock (CircularIndeterminateBaseRotation)
const indeterminateRotation = (t: number) => 90 + (1080 * t) / CYCLE + (t >= CYCLE ? 360 : additionalRotation(t));

// ── Wavy ring geometry (CircularWavyProgressModifiers' CircularShapes) ────
// A RoundedPolygon circle morphing into a star with one point per wavelength around the ring (at least 5), its
// path starting at 12 o'clock, scaled to size − stroke: the waves dip inward from the track's radius.
let morphKey = "";
let morph: Morph | null = null;
let shapeKey = "";
let shape = { d: "", length: 0 };
function vertexCount(): number {
  const r = effectiveSize.value / 2 - props.thickness / 2;
  return Math.max(5, Math.round((2 * Math.PI * r) / Math.max(1, props.wavelength)));
}
function cubicLength(c: Cubic) {
  let len = 0;
  let prev = c.pointOnCurve(0);
  for (let i = 1; i <= 12; i++) {
    const p = c.pointOnCurve(i / 12);
    len += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return len;
}
function waveShape(amplitude: number) {
  const n = vertexCount();
  const S = effectiveSize.value, scale = S - props.thickness;
  const key = `${n}|${S}|${props.thickness}|${amplitude.toFixed(4)}`;
  if (key === shapeKey) return shape;
  if (morphKey !== String(n) || !morph) {
    morph = new Morph(
      createCircle(n).normalized(),
      createStar(n, 1, 0.75, cornerRounding(0.35, 0.4), cornerRounding(0.5)).normalized(),
    );
    morphKey = String(n);
  }
  const cubics = morph.asCubics(amplitude);
  const first = cubics[0]!;
  // Rotate about the center so the path starts at 12 o'clock (ShapeUtil.kt pathFromCubics, startAngle 270)
  const turn = (270 - (Math.atan2(first.anchor0Y - 0.5, first.anchor0X - 0.5) * 180) / Math.PI) * (Math.PI / 180);
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const map = (x: number, y: number) => {
    const dx = x - 0.5, dy = y - 0.5;
    return { x: S / 2 + (dx * cos - dy * sin) * scale, y: S / 2 + (dx * sin + dy * cos) * scale };
  };
  const f = (n: number) => n.toFixed(3);
  let d = "";
  let length = 0;
  for (const c of cubics) {
    const t = c.transformed(map);
    if (!d) d = `M${f(t.anchor0X)},${f(t.anchor0Y)}`;
    d += `C${f(t.control0X)},${f(t.control0Y)} ${f(t.control1X)},${f(t.control1Y)} ${f(t.anchor1X)},${f(t.anchor1Y)}`;
    length += cubicLength(t);
  }
  shapeKey = key;
  shape = { d: d + "Z", length };
  return shape;
}

/** An arc on the track's circle, `from` and `sweep` in degrees clockwise from 12 o'clock */
function arc(from: number, sweep: number): string {
  if (sweep <= 0) return "";
  const S = effectiveSize.value, c = S / 2, r = c - props.thickness / 2;
  const at = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(c + r * Math.cos(a)).toFixed(3)},${(c + r * Math.sin(a)).toFixed(3)}`;
  };
  if (sweep >= 359.999) return `M${at(from)}A${r},${r} 0 1 1 ${at(from + 180)}A${r},${r} 0 1 1 ${at(from)}`;
  return `M${at(from)}A${r},${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(from + sweep)}`;
}

// ── Animation state (plain JS; one frame object assigned per rAF tick) ────
type Mode = "determinate" | "indeterminate";
let mode: Mode = props.indeterminate ? "indeterminate" : "determinate";
let cycleT = 0;
let displayed = clampedValue.value; // 0–100, eases toward the value (our plus, ~300ms to 90%)
let waveOffset = 0;                 // 0–1 around the ring
const handoff = { t0: -1, dur: 0, rot: 0, sweep: 0 };
let still = false;
const amp = new AmplitudeTween();
const VALUE_TAU = 130;

interface Frame { rotation: number; track: string; active: string; dash?: string; dashOffset?: number; length?: number; waveTurn?: number }

function computeFrame(now: number): Frame {
  const S = effectiveSize.value, stroke = props.thickness, cap = stroke / 2;
  let rotation = 0;
  let end: number;
  if (mode === "indeterminate") {
    end = indeterminateSweep(cycleT);
    rotation = indeterminateRotation(cycleT);
  } else if (handoff.t0 >= 0) {
    const t = Math.min(1, (now - handoff.t0) / handoff.dur);
    const f = emphasizedDecelerate(t);
    end = handoff.sweep + (clampedValue.value / 100 - handoff.sweep) * f;
    rotation = (handoff.rot + (360 - handoff.rot) * f) % 360;
    if (t >= 1) { handoff.t0 = -1; rotation = 0; displayed = clampedValue.value; }
  } else {
    end = displayed / 100;
  }

  if (!isWavy.value) {
    // ProgressIndicator.kt: the track starts gapSize past the arc's round cap, `(gap + stroke) / (π·size)` of a turn
    const sweep = end * 360;
    const gapSweep = ((props.gapSize + stroke) / (Math.PI * S)) * 360;
    const g = Math.min(sweep, gapSweep);
    const showTrack = mode === "determinate" || props.trackColor !== undefined;
    return {
      rotation,
      active: arc(0, sweep),
      track: showTrack ? arc(sweep + g, 360 - sweep - 2 * g) : "",
    };
  }

  // Wavy: the progress is a dash along the morphing shape, the waves turning back around the ring; the track
  // is the circle past it, gapSize + a cap away from each end (CircularProgressDrawingCache.updateDrawPaths)
  const a = amp.step(targetAmplitude(props.amplitude, mode === "indeterminate" ? NaN : clampedValue.value / 100), now);
  const { d, length } = waveShape(a);
  const r = S / 2 - cap;
  const trackLength = 2 * Math.PI * r;
  const pStop = end * length;
  const spacing = Math.min(pStop, cap) * 2 + Math.min(pStop, props.gapSize);
  const tStart = end * trackLength + spacing, tStop = trackLength - spacing;
  const toDeg = (len: number) => (len / trackLength) * 360;
  const e = Math.min(pStop, length);
  return {
    rotation,
    track: tStop > tStart ? arc(toDeg(tStart), toDeg(tStop - tStart)) : "",
    active: e > 0 ? d : "",
    dash: e >= length ? undefined : `${e.toFixed(3)} ${(length - e).toFixed(3)}`,
    dashOffset: -waveOffset * length,
    length,
    waveTurn: -waveOffset * 360,
  };
}

const frame = shallowRef<Frame>(computeFrame(0));

let lastTime: number | null = null;
let rafId = 0;

function tick(now: number) {
  const dt = lastTime !== null ? Math.min(now - lastTime, 100) : 0;
  lastTime = now;
  if (mode === "indeterminate") {
    if (!still) cycleT = (cycleT + dt) % CYCLE;
  } else if (handoff.t0 < 0 && dt > 0) {
    displayed += (clampedValue.value - displayed) * (1 - Math.exp(-dt / VALUE_TAU));
  }
  if (isWavy.value && !still && props.wavelength > 0) {
    // One wavelength per second at the default speed: a full turn takes one second per wave
    const speed = props.waveSpeed ?? props.wavelength;
    waveOffset = (waveOffset + (dt * speed) / (props.wavelength * vertexCount() * 1000)) % 1;
  }
  frame.value = computeFrame(now);
  const settled = mode === "determinate" && handoff.t0 < 0 && Math.abs(displayed - clampedValue.value) < 0.01;
  if (settled && !isWavy.value) {
    displayed = clampedValue.value;
    frame.value = computeFrame(now);
    rafId = 0;
    lastTime = null;
    return;
  }
  rafId = requestAnimationFrame(tick);
}

function run() {
  if (!rafId) { lastTime = null; rafId = requestAnimationFrame(tick); }
}
function stop() {
  cancelAnimationFrame(rafId);
  rafId = 0;
  lastTime = null;
}

onMounted(() => {
  still = shouldReduceMotion();
  if (mode === "indeterminate" && still) cycleT = 1500;
  amp.target = -1;
  frame.value = computeFrame(performance.now());
  if (mode === "indeterminate" || isWavy.value) run();
});
onUnmounted(stop);

watch(clampedValue, () => run());
watch(() => [props.variant, props.size, props.thickness, props.wavelength, props.gapSize, props.trackColor], () => {
  frame.value = computeFrame(performance.now());
  run();
});
watch(() => props.indeterminate, (v) => {
  if (v) {
    mode = "indeterminate";
    cycleT = still ? 1500 : 0;
    handoff.t0 = -1;
  } else {
    mode = "determinate";
    if (isWavy.value && !still) {
      // CircularWavyProgressModifiers' handoff: from where the spinning arc is, the ring turns forward into
      // place while the sweep eases into the progress, over 300–600ms by the turn left (EmphasizedDecelerate)
      const rot = indeterminateRotation(cycleT) % 360 || 360;
      handoff.rot = rot;
      handoff.sweep = indeterminateSweep(cycleT);
      handoff.dur = 300 + 300 * ((360 - rot) / 360);
      handoff.t0 = performance.now();
    } else {
      displayed = clampedValue.value;
    }
    cycleT = 0;
  }
  run();
});
</script>

<template>
  <div class="inline-flex flex-col items-center gap-1">
    <span v-if="label && !hideLabel" class="text-label-small text-on-surface-variant">{{ label }}</span>

    <div class="relative">
      <svg
        :width="effectiveSize" :height="effectiveSize"
        :viewBox="`0 0 ${effectiveSize} ${effectiveSize}`"
        fill="none"
        role="progressbar"
        :aria-label="label || undefined"
        :aria-valuenow="indeterminate ? undefined : clampedValue"
        aria-valuemin="0" aria-valuemax="100"
      >
        <g :transform="`rotate(${frame.rotation.toFixed(2)}, ${effectiveSize / 2}, ${effectiveSize / 2})`">
          <path
            data-track
            :d="frame.track"
            fill="none" :stroke-width="thickness" stroke-linecap="round"
            :style="{ stroke: colors.track }"
          />
          <path
            data-active
            :d="frame.active"
            fill="none" :stroke-width="thickness" stroke-linecap="round" stroke-linejoin="round"
            :pathLength="frame.length"
            :stroke-dasharray="frame.dash"
            :stroke-dashoffset="frame.dashOffset"
            :transform="frame.waveTurn ? `rotate(${frame.waveTurn.toFixed(3)}, ${effectiveSize / 2}, ${effectiveSize / 2})` : undefined"
            :style="{ stroke: colors.bar }"
          />
        </g>

        <!-- Percentage label (our plus) — hidden when indeterminate, with slot content, or in a ring too small to hold it -->
        <text
          v-if="!indeterminate && !$slots.default && effectiveSize >= 32"
          :x="effectiveSize / 2" :y="effectiveSize / 2"
          text-anchor="middle" dominant-baseline="middle"
          :style="{
            fill: colors.bar,
            fontSize: `${effectiveSize < 60 ? 11 : 14}px`,
            fontWeight: '600',
            fontFamily: 'var(--font-sans, Roboto, sans-serif)',
          }"
        >{{ clampedValue }}%</text>
      </svg>

      <!-- Slot content centered inside the ring -->
      <div
        v-if="$slots.default"
        class="absolute inset-0 flex items-center justify-center"
      >
        <slot />
      </div>
    </div>
  </div>
</template>
