<script lang="ts">
import type { Morph, RoundedPolygon, ShapeName } from 'shape-morph';

type ShapeMorph = typeof import('shape-morph');
// shape-morph (a port of androidx.graphics.shapes, with the MaterialShapes polygons: ~25 KB minified, ~7.6 KB
// gzipped) comes in its own chunk, loaded by the first indicator that mounts, so the indicator doesn't weigh it on
// whoever imports the library. Until it arrives (a moment, once) the shapes are drawn from the sampled outlines below.
let shapeMorph: ShapeMorph | null = null;
let shapeMorphLoad: Promise<ShapeMorph> | null = null;
function loadShapeMorph() {
  return (shapeMorphLoad ??= import('shape-morph').then((m) => (shapeMorph = m)));
}

/** LoadingIndicatorDefaults.IndeterminateIndicatorPolygons */
const INDETERMINATE_SHAPES: ShapeName[] = ['SoftBurst', 'Cookie9Sided', 'Pentagon', 'Pill', 'Sunny', 'Cookie4Sided', 'Oval'];
/** LoadingIndicatorDefaults.DeterminateIndicatorPolygons: Circle turned 360°/20 (to meet the soft burst's lobes), SoftBurst */
const DETERMINATE_SHAPES = 'determinate';

interface MorphSequence { morphs: Morph[]; scale: number }
// Building morphs is expensive: shared by every indicator with the same shapes, as Compose's morphSequenceCache
const sequenceCache = new Map<string, MorphSequence>();

/** calculateScaleFactor: the shapes keep clear of the box as they turn */
function scaleFactor(polygons: RoundedPolygon[]) {
  let k = 1;
  for (const p of polygons) {
    const [l, t, r, b] = p.calculateBounds();
    const [ml, mt, mr, mb] = p.calculateMaxBounds();
    k = Math.min(k, Math.max((r - l) / (mr - ml), (b - t) / (mb - mt)));
  }
  return k;
}

/** buildMorphSequence: each normalized shape to the next, and for a loop the last back to the first */
function morphSequence(sm: ShapeMorph, shapes: ShapeName[] | typeof DETERMINATE_SHAPES, circular: boolean): MorphSequence {
  const key = `${shapes === DETERMINATE_SHAPES ? shapes : shapes.join(',')}|${circular}`;
  const cached = sequenceCache.get(key);
  if (cached) return cached;
  let polygons: RoundedPolygon[];
  if (shapes === DETERMINATE_SHAPES) {
    const a = Math.PI / 10;
    const cos = Math.cos(a), sin = Math.sin(a);
    polygons = [sm.getShape('Circle').transformed((x, y) => ({ x: x * cos - y * sin, y: x * sin + y * cos })), sm.getShape('SoftBurst')];
  } else {
    // An unknown name morphs through a Circle instead of throwing (shape-morph is loaded lazily here, so this checks
    // its own list rather than importing _shapeName, which would pull it into the main bundle)
    polygons = shapes.map((n) => {
      if (sm.shapeNames.includes(n)) return sm.getShape(n);
      devWarn('MLoadingIndicator', `unknown shape "${String(n)}", drawing a Circle`);
      return sm.getShape('Circle');
    });
  }
  const scale = scaleFactor(polygons);
  const normalized = polygons.map((p) => p.normalized());
  const morphs: Morph[] = [];
  for (let i = 0; i < normalized.length; i++) {
    if (i + 1 < normalized.length) morphs.push(new sm.Morph(normalized[i]!, normalized[i + 1]!));
    else if (circular) morphs.push(new sm.Morph(normalized[i]!, normalized[0]!));
  }
  const seq = { morphs, scale };
  sequenceCache.set(key, seq);
  return seq;
}
</script>

<script setup lang="ts">
/**
 * The M3 Expressive loading indicator — continuously morphs between rounded shapes (soft burst, cookie,
 * pentagon, pill, sunny, oval) via an underdamped spring while slowly rotating. Comes in a plain and a
 * contained (circle-backed) variant. With `progress` it's determinate (Compose's `LoadingIndicator(progress)`): a circle
 * that grows into the soft burst as the value goes from 0 to 1, turning half a turn counterclockwise.
 */
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import type { Cubic } from 'shape-morph';
import { useSpring } from '../composables/_useSpring';
import { shouldReduceMotion } from '../composables/motion';
import { useLocale } from '../composables/useLocale';
import { devWarn } from '../composables/_devWarn';

const props = withDefaults(
  defineProps<{
    /**
     * Overall footprint in px. The active shape sits inset within it (38/48 ratio) unless contained, where it
     * scales to 55% of size.
     */
    size?: number;
    /**
     * Wraps the shape in a filled container circle, and recolors the shape to the OnXContainer role instead of
     * the bare X role
     */
    contained?: boolean;
    /** Active shape (and container, when contained) color */
    color?: "primary" | "secondary" | "tertiary" | "error";
    /** Aria label for the indicator's status role — falls back to the locale string ('Loading') when omitted */
    label?: string;
    /**
     * Makes it determinate: the progress from 0 to 1 (coerced into that range). The shape morphs from a circle to
     * the soft burst and turns counterclockwise up to 180° as it grows (Compose's determinate `LoadingIndicator`);
     * changes ease in on ProgressIndicatorDefaults.ProgressAnimationSpec. Leave it out (or null) for the
     * indeterminate loop
     */
    progress?: number | null;
    /**
     * Whether a `progress` change eases in (the default) or is drawn right away, as Compose's determinate
     * `LoadingIndicator` itself does. Turn it off when the value already follows something live, like a finger
     * (MPullToRefresh does)
     */
    animateProgress?: boolean;
    /**
     * Your own sequence of M3 shapes (MaterialShapes names, as `MShape` takes, at least two) to morph through
     * instead of the default seven, like Compose's `LoadingIndicator(polygons)`: in a loop (the last back to the
     * first), or for a `progress`, from the first to the last across the range
     */
    shapes?: ShapeName[];
  }>(),
  { size: 48, contained: false, color: "primary", progress: null, animateProgress: true },
);

const locale = useLocale();

// ContainedActiveColor is a different role (OnXContainer) from the bare
// ActiveIndicatorColor (X) — the shape recolors when it gains the contained
// circle behind it, it's not just the same tone on a new background.
const colorMap: Record<"primary" | "secondary" | "tertiary" | "error", { active: string; containedActive: string; container: string }> = {
  primary:   { active: "var(--color-primary)",   containedActive: "var(--color-on-primary-container)",   container: "var(--color-primary-container)"   },
  secondary: { active: "var(--color-secondary)", containedActive: "var(--color-on-secondary-container)", container: "var(--color-secondary-container)" },
  tertiary:  { active: "var(--color-tertiary)",  containedActive: "var(--color-on-tertiary-container)",  container: "var(--color-tertiary-container)"  },
  error:     { active: "var(--color-error)",     containedActive: "var(--color-on-error-container)",     container: "var(--color-error-container)"     },
};
const svgColor = computed(() => colorMap[props.color]);
const activeColor = computed(() => (props.contained ? svgColor.value.containedActive : svgColor.value.active));

// LoadingIndicatorTokens: ActiveSize=38dp against ContainerHeight/Width=48dp
// — the bare shape doesn't fill its container, it sits inset within it.
const BARE_RATIO = 38 / 48;
const innerSize = computed(() => Math.round(props.size * (props.contained ? 0.55 : BARE_RATIO)));

// ── Shape morph geometry ───────────────────────────────────────────────────
// Every shape is sampled as a radius multiplier at the same K angles, so any
// two shapes can be linearly interpolated point-by-point into a smooth
// in-between silhouette — the same trick as MSpinner's wavy path, applied to
// a rotating cast of shapes instead of a single fixed waveform.
const K = 120;
const R = 36;
// Hard ceiling on the sampled radius: the spring's overshoot can transiently
// push a point's interpolated radius past both shapes' own peaks, and the
// most eccentric shape (pill) already sits close to the viewBox edge — this
// keeps every shape's silhouette fully inside the 0..100 viewBox at all times.
const MAX_R = 47;
const angles: number[] = [];
const cosT: number[] = [];
const sinT: number[] = [];
for (let i = 0; i < K; i++) {
  const theta = (2 * Math.PI * i) / K - Math.PI / 2;
  angles.push(theta);
  cosT.push(Math.cos(theta));
  sinT.push(Math.sin(theta));
}

// Same seven-shape sequence (and rough proportions) as Google's own
// androidx.compose.material3.LoadingIndicator: SoftBurst → Cookie9Sided →
// Pentagon → Pill → Sunny → Cookie4Sided → Oval → (loops back to SoftBurst).
// Only the stand-in while shape-morph loads (see above): the real polygons replace these at the next morph.
// Each is approximated as a radius multiplier at the same K angles as the rest.
type ShapeFn = (theta: number) => number;
function ellipse(a: number, b: number): ShapeFn {
  return (t) => (a * b) / Math.sqrt((b * Math.cos(t)) ** 2 + (a * Math.sin(t)) ** 2);
}
const shapeFns: ShapeFn[] = [
  (t) => 1 + 0.07 * Math.cos(10 * t), // soft burst
  (t) => 1 + 0.15 * Math.cos(9 * t), // cookie (9 lobes)
  (t) => 1 + 0.1 * Math.cos(5 * t) + 0.02 * Math.cos(10 * t), // pentagon
  ellipse(1.3, 0.7), // pill
  (t) => 1 + 0.22 * Math.cos(8 * t), // sunny (8-point burst)
  (t) => 1 + 0.16 * Math.cos(4 * t), // cookie (4 lobes)
  ellipse(1.2, 0.8), // oval
];
const shapes: number[][] = shapeFns.map((fn) => angles.map(fn));
const SHAPE_COUNT = shapes.length;
// LoadingIndicatorDefaults.DeterminateIndicatorPolygons: Circle (turned 360°/20, which a circle doesn't show) →
// SoftBurst, one morph across the whole range
const CIRCLE: number[] = angles.map(() => 1);

// Timing/physics mirror the real component: ~650ms per shape, morphed by an
// underdamped spring (dampingRatio 0.6, stiffness 200) rather than a fixed
// easing curve — it overshoots slightly and settles, which is what reads as
// a "bounce". The exact same progress value drives a synced +90° rotation
// swing on top of a slow constant spin, so the turn is what visually carries
// the shape change instead of the two feeling like separate animations.
const MORPH_INTERVAL_MS = 650;
const GLOBAL_ROTATION_MS = 4666;
const DAMPING = 0.6;
const OMEGA_N = Math.sqrt(200);
const OMEGA_D = OMEGA_N * Math.sqrt(1 - DAMPING * DAMPING);

function springProgress(tSec: number): number {
  if (tSec <= 0) return 0;
  const decay = Math.exp(-DAMPING * OMEGA_N * tSec);
  return 1 - decay * (Math.cos(OMEGA_D * tSec) + ((DAMPING * OMEGA_N) / OMEGA_D) * Math.sin(OMEGA_D * tSec));
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

const ptX = new Float64Array(K);
const ptY = new Float64Array(K);

// Straight segments between the K sampled points would facet visibly on the
// more eccentric shapes (the pill/oval's tips are high-curvature and get
// under-sampled by uniform angle steps) — a closed Catmull-Rom spline
// (converted to cubic Béziers) keeps every edge tangent-smooth regardless.
function buildPath(from: number[], to: number[], f: number): string {
  for (let i = 0; i < K; i++) {
    const r = Math.min(R * (from[i]! + (to[i]! - from[i]!) * f), MAX_R);
    ptX[i] = 50 + r * cosT[i]!;
    ptY[i] = 50 + r * sinT[i]!;
  }
  let d = `M${ptX[0]!.toFixed(2)},${ptY[0]!.toFixed(2)}`;
  for (let i = 0; i < K; i++) {
    const i0 = (i - 1 + K) % K;
    const i1 = i;
    const i2 = (i + 1) % K;
    const i3 = (i + 2) % K;
    const c1x = ptX[i1]! + (ptX[i2]! - ptX[i0]!) / 6;
    const c1y = ptY[i1]! + (ptY[i2]! - ptY[i0]!) / 6;
    const c2x = ptX[i2]! - (ptX[i3]! - ptX[i1]!) / 6;
    const c2y = ptY[i2]! - (ptY[i3]! - ptY[i1]!) / 6;
    d += `C${c1x.toFixed(2)},${c1y.toFixed(2)},${c2x.toFixed(2)},${c2y.toFixed(2)},${ptX[i2]!.toFixed(2)},${ptY[i2]!.toFixed(2)}`;
  }
  return d + "Z";
}

// ── The real shapes ────────────────────────────────────────────────────────
// The MaterialShapes polygons morphed by shape-morph's Morph, as Compose draws them: Compose's default sequences,
// or `shapes`. Scaled by calculateScaleFactor and re-centered on every frame, like processPath.
function cubicsPath(cubics: Cubic[], k: number): string {
  const s = 100 * k;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of cubics) {
    for (let j = 0; j < 8; j += 2) {
      const x = c.points[j]!, y = c.points[j + 1]!;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const ox = 50 - ((minX + maxX) / 2) * s;
  const oy = 50 - ((minY + maxY) / 2) * s;
  const f = (v: number, o: number) => (v * s + o).toFixed(2);
  const first = cubics[0];
  if (!first) return "";
  let d = `M${f(first.points[0]!, ox)},${f(first.points[1]!, oy)}`;
  for (const c of cubics) {
    const q = c.points;
    d += `C${f(q[2]!, ox)},${f(q[3]!, oy)},${f(q[4]!, ox)},${f(q[5]!, oy)},${f(q[6]!, ox)},${f(q[7]!, oy)}`;
  }
  return d + "Z";
}
const shapesReady = ref(!!shapeMorph);
if (!shapeMorph && typeof window !== "undefined") loadShapeMorph().then(() => { shapesReady.value = true; }, () => {});
const customShapes = computed(() => (props.shapes && props.shapes.length >= 2 ? props.shapes : null));
const loopSeq = computed(() => (shapesReady.value && shapeMorph ? morphSequence(shapeMorph, customShapes.value ?? INDETERMINATE_SHAPES, true) : null));
const detSeq = computed(() => (shapesReady.value && shapeMorph ? morphSequence(shapeMorph, customShapes.value ?? DETERMINATE_SHAPES, false) : null));
// The loop takes the real shapes at its next morph (no jump mid-morph), or right away for your own shapes
let activeLoop: MorphSequence | null = null;
watch(loopSeq, (seq, old) => {
  if (!svgEl.value || determinate.value) return;
  if (old || customShapes.value) startLoop();
});
let lastProgress = 0;
watch(detSeq, () => { if (svgEl.value && determinate.value) drawDeterminate(lastProgress); });
const shapeCount = () => activeLoop?.morphs.length ?? SHAPE_COUNT;

const pathEl = ref<SVGPathElement | null>(null);
const svgEl = ref<SVGSVGElement | null>(null);
const prefersReducedMotion = ref(false);

let rafId = 0;
let mountTime = -1;
let shapeIndex = 0;
let segStart = -1;
let morphRotationTarget = 90; // starts at a quarter turn, like the source component

function tick(now: number) {
  if (mountTime < 0) mountTime = now;
  if (segStart < 0) segStart = now;

  const reduced = prefersReducedMotion.value;
  const interval = reduced ? MORPH_INTERVAL_MS * 1.8 : MORPH_INTERVAL_MS;
  let elapsed = now - segStart;
  if (elapsed >= interval) {
    if (!activeLoop && loopSeq.value) activeLoop = loopSeq.value;
    shapeIndex = (shapeIndex + 1) % shapeCount();
    morphRotationTarget = (morphRotationTarget + 90) % 360;
    segStart = now;
    elapsed = 0;
  }

  const p = reduced ? easeInOut(elapsed / interval) : springProgress(elapsed / 1000);
  const seq = activeLoop;
  if (seq) {
    pathEl.value?.setAttribute("d", cubicsPath(seq.morphs[shapeIndex % seq.morphs.length]!.asCubics(p), seq.scale));
  } else {
    const from = shapes[shapeIndex]!;
    const to = shapes[(shapeIndex + 1) % SHAPE_COUNT]!;
    pathEl.value?.setAttribute("d", buildPath(from, to, p));
  }

  if (!reduced && svgEl.value) {
    const globalDeg = (((now - mountTime) / GLOBAL_ROTATION_MS) * 360) % 360;
    svgEl.value.style.transform = `rotate(${(p * 90 + morphRotationTarget + globalDeg).toFixed(2)}deg)`;
  }

  rafId = requestAnimationFrame(tick);
}

// ── Determinate ─────────────────────────────────────────────────────────────
const determinate = computed(() => props.progress != null);
const coerced = computed(() => {
  const v = Number(props.progress);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
});
// ProgressIndicatorDefaults.ProgressAnimationSpec: spring(DampingRatioNoBouncy, StiffnessVeryLow), what Compose
// recommends for animating a progress (its sample does so). Sprung in percent so the settle threshold is fine
const PROGRESS_SPRING = { dampingRatio: 1, stiffness: 50 };
function drawDeterminate(p: number) {
  lastProgress = p;
  const seq = detSeq.value;
  if (seq) {
    // Compose: the morph for this part of the range, at the progress within it (1 at the very end)
    const n = seq.morphs.length;
    const i = Math.min(Math.floor(n * p), n - 1);
    const local = p === 1 && i === n - 1 ? 1 : (p * n) % 1;
    pathEl.value?.setAttribute("d", cubicsPath(seq.morphs[i]!.asCubics(local), seq.scale));
  } else {
    pathEl.value?.setAttribute("d", buildPath(CIRCLE, shapes[0]!, p));
  }
  // Counterclockwise, -progress × 180°
  if (svgEl.value) svgEl.value.style.transform = `rotate(${(-p * 180).toFixed(2)}deg)`;
}
const progressSpring = useSpring(
  () => [determinate.value ? coerced.value * 100 : 0],
  ([v]) => { if (determinate.value) drawDeterminate(v! / 100) },
  PROGRESS_SPRING,
);

function startLoop() {
  cancelAnimationFrame(rafId);
  mountTime = -1;
  segStart = -1;
  shapeIndex = 0;
  morphRotationTarget = 90;
  const seq = (activeLoop = loopSeq.value);
  pathEl.value?.setAttribute("d", seq ? cubicsPath(seq.morphs[0]!.asCubics(0), seq.scale) : buildPath(shapes[0]!, shapes[0]!, 0));
  rafId = requestAnimationFrame(tick);
}

// Not animated: jump to each new value (registered after useSpring's own watcher, so this cancels its frame)
watch(coerced, () => { if (determinate.value && !props.animateProgress) progressSpring.snap() });

// Switching modes: the loop stops for a progress and restarts without one
watch(determinate, (d) => {
  if (d) {
    cancelAnimationFrame(rafId);
    rafId = 0;
    progressSpring.snap();
  } else {
    startLoop();
  }
});

onMounted(() => {
  prefersReducedMotion.value = shouldReduceMotion();
  if (determinate.value) progressSpring.snap();
  else startLoop();
});
onUnmounted(() => cancelAnimationFrame(rafId));
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center"
    :class="contained ? 'rounded-full' : undefined"
    :style="{ width: `${size}px`, height: `${size}px`, backgroundColor: contained ? svgColor.container : undefined }"
    :role="determinate ? 'progressbar' : 'status'"
    :aria-label="label ?? locale.loading"
    :aria-valuemin="determinate ? 0 : undefined"
    :aria-valuemax="determinate ? 100 : undefined"
    :aria-valuenow="determinate ? Math.round(coerced * 100) : undefined"
  >
    <svg
      ref="svgEl"
      :width="innerSize"
      :height="innerSize"
      viewBox="0 0 100 100"
      shape-rendering="geometricPrecision"
      style="transform-origin: 50% 50%"
    >
      <path ref="pathEl" shape-rendering="geometricPrecision" :style="{ fill: activeColor }" />
    </svg>
  </span>
</template>
