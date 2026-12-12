<script setup lang="ts">
/**
 * A linear progress indicator — determinate, indeterminate, or the M3 Expressive wavy variant. The wavy one
 * switches smoothly from indeterminate to a value: the moving lines run off the track, then the bar grows into it.
 */
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from "vue";
import { wavePath } from "../composables/_wavePath";
import { AmplitudeTween, emphasizedAccelerate, progressColors, targetAmplitude, type ProgressAmplitude } from "../composables/_progressIndicator";
import { shouldReduceMotion } from "../composables/motion";

const props = withDefaults(
  defineProps<{
    /** Progress 0–100 (omit for indeterminate) */
    value?: number;
    /** Indeterminate animation — also implied by omitting value */
    indeterminate?: boolean;
    /** Bar color: an M3 role or any CSS color (`#fff` over a photo, say) */
    color?: "primary" | "secondary" | "tertiary" | "error" | (string & {});
    /** Track color: an M3 role or any CSS color. Default secondary-container for primary (the M3 token), another role's own container, or the bar color at 24% for a CSS color */
    trackColor?: string;
    /** Bar style */
    variant?: "linear" | "wavy";
    /** Label text above the bar, and the progress bar's accessible name */
    label?: string;
    /** Keep `label` as the accessible name only, without showing it */
    hideLabel?: boolean;
    /** Stroke width in px, for the bar and the track (LinearProgressIndicatorTokens ActiveThickness/TrackThickness: 4dp) */
    thickness?: number;
    /** Space between the bar and the track, in px (TrackActiveSpace: 4dp) */
    gapSize?: number;
    /** Diameter of the stop indicator at the end of a determinate track, in px; never wider than `thickness`; 0 hides it (StopSize: 4dp) */
    stopSize?: number;
    /** wavy: length of one wave, in px. Default 40 with a value, 20 while indeterminate (ActiveWaveWavelength / IndeterminateActiveWaveWavelength) */
    wavelength?: number;
    /** wavy: how fast the wave travels toward the start, in px per second. Default one wavelength per second; 0 stops it */
    waveSpeed?: number;
    /**
     * wavy: wave height as a fraction (0–1) of its 3px maximum (ActiveWaveAmplitude), or a function of the
     * progress (0–1, NaN while indeterminate). Default Compose's: flat up to 10% and from 95%, full in between
     */
    amplitude?: ProgressAmplitude;
  }>(),
  { color: "primary", variant: "linear", thickness: 4, gapSize: 4, stopSize: 4 },
);

const isIndeterminate = computed(() => props.indeterminate || props.value === undefined);
const clampedValue    = computed(() => Math.min(100, Math.max(0, props.value ?? 0)));

// Both colors go through custom properties on the root, read by the bar/track/wave below.
const colorVars = computed(() => {
  const { bar, track } = progressColors(props.color, props.trackColor);
  return { "--m3-progress-bar": bar, "--m3-progress-track": track };
});

// ── Flat determinate (LinearProgressIndicator) ─────────────────────────────
// Round caps: the bar reaches half a stroke past the value (at least a dot), the track starts gapSize past the
// bar's cap. With no progress the gap closes (Compose: `progress + min(progress, gapFraction)`).
const th = computed(() => props.thickness);
const flatBarWidth = computed(() => {
  const v = clampedValue.value;
  return v > 0 ? `min(100%, max(${th.value}px, calc(${v}% + ${th.value / 2}px)))` : "0px";
});
const flatTrackLeft = computed(() => {
  const v = clampedValue.value;
  return `max(0px, calc(${v}% + min(${v}%, ${props.gapSize + th.value}px) - ${th.value / 2}px))`;
});
// ProgressIndicatorDefaults.drawStopIndicator: never larger than the track, inset by the spare height (≤ 6dp)
const flatStop = computed(() => {
  const size = Math.min(props.stopSize, th.value);
  return { size, offset: Math.min((th.value - size) / 2, 6) };
});

// ── Path-drawn bar: wavy (determinate and indeterminate) and flat indeterminate ──
const usesEngine = computed(() => props.variant === "wavy" || isIndeterminate.value);
const AMPLITUDE_PX = 3; // LinearProgressIndicatorTokens.ActiveWaveAmplitude (LargeHeight 10 = 4 + 2×3)
const maxAmplitude = computed(() => (props.variant === "wavy" ? AMPLITUDE_PX : 0));
const engineHeight = computed(() => th.value + 2 * maxAmplitude.value);

// Indeterminate (ProgressIndicator.kt keyframes + LinearWavyProgressModifiers): two lines run along the track
// over a 1750ms cycle, heads and tails on EmphasizedAccelerate; the track fills the rest, gapSize away from
// their caps. Once a value arrives the lines on the track finish leaving it at up to 2.5x speed (lines that
// haven't entered are skipped), then the bar grows from the empty track into the value over
// WavyProgressIndicatorDefaults.ProgressAnimationSpec (500ms, linear).
const CYCLE = 1750;
const LINES = [
  { head: [0, 1000], tail: [250, 1000] },
  { head: [650, 850], tail: [900, 850] },
] as const;
const FIRST_LINE_EXIT = 250 + 1000;
const SECOND_LINE_ENTERS = 650;
const DET_WAVELENGTH = 40;    // ActiveWaveWavelength
const INDET_WAVELENGTH = 20;  // IndeterminateActiveWaveWavelength
const HANDOFF_MAX_SPEED = 2.5;
const HANDOFF_RAMP = 150;
const HANDOFF_ACCEL = (HANDOFF_MAX_SPEED - 1) / HANDOFF_RAMP;
const HANDOFF_RAMP_DISTANCE = ((1 + HANDOFF_MAX_SPEED) / 2) * HANDOFF_RAMP;
const GROW_MS = 500;
const VALUE_TAU = 130; // our plus: the drawn value eases toward a new one (~300ms to 90%)

const keyframe = ([delay, dur]: readonly [number, number], t: number) =>
  t <= delay ? 0 : t >= delay + dur ? 1 : emphasizedAccelerate((t - delay) / dur);
// How far into the cycle the exit gets in `time` ms, ramping from 1x to 2.5x over 150ms
const handoffDistance = (time: number) =>
  time <= HANDOFF_RAMP
    ? time + (HANDOFF_ACCEL / 2) * time * time
    : HANDOFF_RAMP_DISTANCE + HANDOFF_MAX_SPEED * (time - HANDOFF_RAMP);

// ── rAF state (plain JS, the DOM written once per frame) ─────────────────
type Mode = "determinate" | "indeterminate" | "leaving";
let mode: Mode = "determinate";
let cycleT = 0;
let drawSecond = true;
let leaveFrom = 0, leaveTo = 0, leaveTime = 0;
let growT0 = -1;
let handoff = 1;
let displayed = 0;     // drawn progress, 0–100
let waveShift = 0;     // px along the wave
let width = 0;
let still = false;     // reduced motion: no travelling wave, a frozen indeterminate frame
const amp = new AmplitudeTween();

const rootEl   = ref<HTMLDivElement | null>(null);
const trackEl  = ref<SVGPathElement | null>(null);
const activeEl = ref<SVGPathElement | null>(null);
const stopEl   = ref<SVGCircleElement | null>(null);

let lastTime: number | null = null;
let rafId = 0;

const lineAt = (i: number, t: number): [number, number] => {
  const l = LINES[i]!;
  return [keyframe(l.tail, t), keyframe(l.head, t)];
};
const wavelength = () => props.wavelength ?? (mode === "determinate" ? DET_WAVELENGTH : INDET_WAVELENGTH);

/** Draws the track, the bar(s) and the stop indicator: LinearWavyProgressModifiers' updateDrawPaths + drawStopIndicator */
function draw() {
  const track = trackEl.value, active = activeEl.value;
  if (!track || !active) return;
  if (rootEl.value) width = rootEl.value.clientWidth || width;
  const W = width;
  const stroke = th.value;
  const cap = stroke / 2;
  const mid = engineHeight.value / 2;
  const f = (n: number) => n.toFixed(2);
  const fractions: number[] = [];
  if (mode === "determinate") fractions.push(0, (displayed / 100) * handoff);
  else {
    fractions.push(...lineAt(0, cycleT));
    fractions.push(...(drawSecond ? lineAt(1, cycleT) : [0, 0]));
  }
  const waveOpts = { wavelength: wavelength(), amplitude: maxAmplitude.value * amp.value, base: mid, shift: waveShift };
  let gap = props.gapSize;
  let visible = false;
  let nextEnd = W - cap;
  let t = `M${f(nextEnd)},${f(mid)}`;
  let a = "";
  for (let i = 0; i < fractions.length / 2; i++) {
    const s = fractions[2 * i]!, e = fractions[2 * i + 1]!;
    const tail = s * W, head = e * W;
    if (i === 0) {
      // Right as the bar enters, the gap grows in with it
      gap = head < cap ? 0 : Math.min(head - cap, props.gapSize);
      visible = head >= cap;
    }
    const hi = Math.max(cap, W - cap);
    const aHead = Math.min(Math.max(head, cap), hi);
    const aTail = Math.min(Math.max(tail, cap), hi);
    if (e - s > 0) a += wavePath(aTail, aHead, waveOpts);
    const spacing = visible ? gap + 2 * cap : gap;
    if (nextEnd > aHead + spacing) t += `L${f(Math.max(cap, aHead + spacing))},${f(mid)}`;
    if (head > tail) {
      nextEnd = Math.max(cap, aTail - spacing);
      t += `M${f(nextEnd)},${f(mid)}`;
    }
  }
  if (nextEnd > cap) t += `L${f(cap)},${f(mid)}`;
  track.setAttribute("d", t);
  active.setAttribute("d", a);

  const stop = stopEl.value;
  if (stop) {
    let size = mode === "determinate" ? Math.min(stroke, props.stopSize * handoff) : 0;
    const xOffset = size === stroke ? 0 : stroke / 4;
    let x = W - size - xOffset;
    const progressX = W * fractions[1]! + cap;
    if (x <= progressX) { size = Math.max(0, size - (progressX - x)); x = progressX; }
    stop.setAttribute("cx", f(x + size / 2));
    stop.setAttribute("cy", f(mid));
    stop.setAttribute("r", f(size / 2));
  }
}

function startIndeterminate() {
  mode = "indeterminate";
  // Reduced motion freezes the cycle (Compose stops infinite animations): on a frame with a line on the track
  cycleT = still ? 500 : 0;
  drawSecond = true;
  growT0 = -1;
}

function beginLeave(now: number) {
  drawSecond = drawSecond && cycleT > SECOND_LINE_ENTERS;
  leaveFrom = cycleT;
  leaveTo = drawSecond ? CYCLE : FIRST_LINE_EXIT;
  leaveTime = 0;
  if (leaveTo <= cycleT || still) startGrow(now);
  else mode = "leaving";
}

function startGrow(now: number) {
  mode = "determinate";
  displayed = clampedValue.value;
  growT0 = now;
  handoff = still ? 1 : 0;
  if (still) growT0 = -1;
  amp.snap(targetAmplitude(props.amplitude, clampedValue.value / 100));
}

function tick(now: number) {
  const dt = lastTime !== null ? Math.min(now - lastTime, 100) : 0;
  lastTime = now;

  if (mode === "indeterminate") {
    if (!isIndeterminate.value) beginLeave(now);
    else if (!still) {
      cycleT += dt;
      if (cycleT >= CYCLE) { cycleT %= CYCLE; drawSecond = true; }
    }
  } else if (mode === "leaving") {
    if (isIndeterminate.value) mode = "indeterminate";
    else {
      leaveTime += dt;
      cycleT = Math.min(leaveFrom + handoffDistance(leaveTime), leaveTo);
      if (cycleT >= leaveTo) startGrow(now);
    }
  } else if (isIndeterminate.value) {
    startIndeterminate();
  }

  if (mode === "determinate") {
    if (growT0 >= 0) {
      handoff = Math.min(1, (now - growT0) / GROW_MS);
      displayed = clampedValue.value;
      if (handoff >= 1) growT0 = -1;
    } else if (dt > 0) {
      displayed += (clampedValue.value - displayed) * (1 - Math.exp(-dt / VALUE_TAU));
    }
  }

  amp.step(targetAmplitude(props.amplitude, mode === "determinate" ? clampedValue.value / 100 : NaN), now);
  const wl = wavelength();
  if (!still && wl > 0) waveShift = (waveShift + ((props.waveSpeed ?? wl) * dt) / 1000) % wl;

  draw();
  rafId = requestAnimationFrame(tick);
}

function start() {
  stop();
  still = shouldReduceMotion();
  handoff = 1;
  growT0 = -1;
  displayed = clampedValue.value;
  amp.target = -1;
  if (isIndeterminate.value) startIndeterminate();
  else mode = "determinate";
  amp.step(targetAmplitude(props.amplitude, mode === "determinate" ? clampedValue.value / 100 : NaN), performance.now());
  draw(); // first frame now, not one frame late
  rafId = requestAnimationFrame(tick);
}

function stop() {
  cancelAnimationFrame(rafId);
  rafId = 0;
  lastTime = null;
}

onMounted(() => { if (usesEngine.value) start(); });
onUnmounted(stop);
watch([usesEngine, () => props.variant], async ([on], [wasOn]) => {
  if (!on) { stop(); return; }
  if (on !== wasOn || !rafId) { await nextTick(); start(); }
});
</script>

<template>
  <div class="flex flex-col gap-1" :style="colorVars">
    <span v-if="label && !hideLabel" class="text-label-small text-on-surface-variant">{{ label }}</span>

    <!-- ── Flat determinate ──────────────────────────────────────────────── -->
    <div
      v-if="!usesEngine"
      class="relative w-full overflow-hidden m3-rtl:-scale-x-100"
      :style="{ height: `${th}px` }"
      role="progressbar"
      :aria-label="label || undefined"
      :aria-valuenow="clampedValue"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <div
        class="absolute inset-y-0 left-0 w-(--m3-progress-bar-width) rounded-full transition-[width] duration-300 ease-in-out bg-(--m3-progress-bar)"
        :style="{ '--m3-progress-bar-width': flatBarWidth }"
      />
      <div
        class="absolute inset-y-0 right-0 left-(--m3-progress-track-start) rounded-full transition-[left] duration-300 ease-in-out bg-(--m3-progress-track)"
        :style="{ '--m3-progress-track-start': flatTrackLeft }"
      />
      <div
        v-if="flatStop.size > 0"
        data-stop
        class="absolute top-1/2 -translate-y-1/2 rounded-full bg-(--m3-progress-bar)"
        :style="{ right: `${flatStop.offset}px`, width: `${flatStop.size}px`, height: `${flatStop.size}px` }"
      />
    </div>

    <!-- ── Drawn by the rAF tick: wavy, and the flat indeterminate lines ─── -->
    <div
      v-else
      ref="rootEl"
      class="relative w-full m3-rtl:-scale-x-100"
      :style="{ height: `${engineHeight}px` }"
      role="progressbar"
      :aria-label="label || undefined"
      :aria-valuenow="isIndeterminate ? undefined : clampedValue"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <svg class="absolute inset-0 block h-full w-full overflow-visible" aria-hidden="true">
        <path ref="trackEl" data-track fill="none" class="stroke-(--m3-progress-track)" :stroke-width="th" stroke-linecap="round" />
        <path ref="activeEl" data-active fill="none" class="stroke-(--m3-progress-bar)" :stroke-width="th" stroke-linecap="round" stroke-linejoin="round" />
        <circle ref="stopEl" data-stop r="0" class="fill-(--m3-progress-bar)" />
      </svg>
    </div>
  </div>
</template>
