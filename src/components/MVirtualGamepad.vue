<script lang="ts">
/** A button of `MVirtualGamepad` */
export type GamepadButton = 'a' | 'b' | 'x' | 'y' | 'l' | 'r' | 'start' | 'select' | 'up' | 'down' | 'left' | 'right'

/** An analog stick's value: x right-positive, y down-positive (like the Gamepad API), both -1…1 */
export interface GamepadStick {
  x: number
  y: number
  /** Distance from the center after the dead zone, 0…1 */
  magnitude: number
  /** Direction in degrees, 0 = right, 90 = down (0 when centered) */
  angle: number
}
</script>

<script setup lang="ts">
/**
 * MVirtualGamepad — an on-screen touch gamepad: an analog joystick (with a dead zone) or a D-pad on the left, ABXY (or
 * A / B) face buttons on the right, optional shoulder buttons, start / select, and an optional right stick. Built for
 * several fingers at once: each cluster follows its own pointer, a finger can slide across the face buttons or the
 * D-pad (diagonals press two directions), and the stick springs back to the center when let go. Emits `stick` with the
 * analog value (x right, y down, -1…1, rescaled outside the dead zone) and `press` / `release` per button; `state()`
 * reads everything at once for a game loop. Haptic feedback on press (the library's `haptic`, which a native shell
 * can replace). Every control is also a real button for keyboards and screen readers (Space / Enter hold a button,
 * arrows push a focused stick). Stays left-to-right in RTL pages. Not an M3 component.
 *
 * @slot button A face button's content (`{ button, pressed }`), instead of its letter
 * @event stick Emitted with `{ stick: 'left' | 'right', value }` whenever a stick moves
 * @event press Emitted with the button when it goes down
 * @event release Emitted with the button when it comes up
 */
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import MIcon from './MIcon.vue'
import { useLocale } from '../composables/useLocale'
import { haptic } from '../composables/haptics'
import { shouldReduceMotion } from '../composables/motion'
import { FAST_SPATIAL } from '../composables/_useSpring'
import { playSamples, sampleSpring } from '../composables/_springAnimation'

const props = withDefaults(
  defineProps<{
    /** Left cluster */
    left?: 'joystick' | 'dpad' | 'none'
    /** Face buttons */
    right?: 'abxy' | 'ab' | 'none'
    /** A second analog stick next to the face buttons */
    rightStick?: boolean
    /** L and R shoulder buttons */
    shoulders?: boolean
    /** Select and start in the middle */
    menu?: boolean
    /** Fraction of the stick's radius that reads as 0 */
    deadZone?: number
    /** Size of the controls */
    size?: 'sm' | 'md' | 'lg'
    /** Vibrate on press */
    haptics?: boolean
    /** Accessible name (default: the locale's "Gamepad") */
    label?: string
  }>(),
  { left: 'joystick', right: 'abxy', rightStick: false, shoulders: true, menu: true, deadZone: 0.15, size: 'md', haptics: true },
)

const emit = defineEmits<{
  stick: [e: { stick: 'left' | 'right'; value: GamepadStick }]
  press: [button: GamepadButton]
  release: [button: GamepadButton]
}>()

defineSlots<{ button?: (p: { button: GamepadButton; pressed: boolean }) => unknown }>()

const t = useLocale()
const scale = computed(() => ({ sm: 0.8, md: 1, lg: 1.2 })[props.size])
const stickSize = computed(() => Math.round(128 * scale.value))
const faceSize = computed(() => Math.round(52 * scale.value))

// ── Buttons ──────────────────────────────────────────────────────────────

const pressed = reactive(new Set<GamepadButton>())
/** Who holds each button (pointer ids, or 'key'), so two fingers on one button release it once */
const holders = new Map<GamepadButton, Set<number | 'key'>>()

function down(b: GamepadButton, by: number | 'key') {
  const h = holders.get(b) ?? new Set()
  holders.set(b, h)
  const was = h.size > 0
  h.add(by)
  if (was) return
  pressed.add(b)
  emit('press', b)
  if (props.haptics) haptic('keyboardTap')
}
function up(b: GamepadButton, by: number | 'key') {
  const h = holders.get(b)
  if (!h?.delete(by) || h.size) return
  pressed.delete(b)
  emit('release', b)
}

// Clusters (face buttons, D-pad): one pointer per finger, hit-tested on every move so a finger can slide across
type Cluster = 'face' | 'dpad'
const fingers = new Map<number, { cluster: Cluster; held: Set<GamepadButton> }>()

const FACE_POS: Record<'a' | 'b' | 'x' | 'y', [number, number]> = { y: [0, -1], x: [-1, 0], b: [1, 0], a: [0, 1] }
const faceButtons = computed<('a' | 'b' | 'x' | 'y')[]>(() => (props.right === 'ab' ? ['b', 'a'] : props.right === 'abxy' ? ['y', 'x', 'b', 'a'] : []))
function facePos(b: 'a' | 'b' | 'x' | 'y'): [number, number] {
  // Two buttons sit on a diagonal, A low on the left
  if (props.right === 'ab') return b === 'a' ? [-0.55, 0.45] : [0.55, -0.45]
  return FACE_POS[b]
}

/** Buttons under a point of a cluster's box */
function hit(cluster: Cluster, el: HTMLElement, x: number, y: number): GamepadButton[] {
  const r = el.getBoundingClientRect()
  const cx = r.left + r.width / 2
  const cy = r.top + r.height / 2
  const dx = (x - cx) / (r.width / 2)
  const dy = (y - cy) / (r.height / 2)
  if (cluster === 'dpad') {
    const out: GamepadButton[] = []
    if (Math.hypot(dx, dy) < 0.2 || Math.hypot(dx, dy) > 1.5) return out
    // 8-way: a direction counts within 67.5° of its axis, so diagonals press two
    const a = (Math.atan2(dy, dx) * 180) / Math.PI
    if (Math.abs(a) < 67.5) out.push('right')
    if (Math.abs(a) > 112.5) out.push('left')
    if (a > 22.5 && a < 157.5) out.push('down')
    if (a < -22.5 && a > -157.5) out.push('up')
    return out
  }
  let best: GamepadButton | null = null
  let bestD = 0.48
  for (const b of faceButtons.value) {
    const [px, py] = facePos(b)
    const d = Math.hypot(dx - (px * 2) / 3, dy - (py * 2) / 3)
    if (d < bestD) { bestD = d; best = b }
  }
  return best ? [best] : []
}

function setHeld(id: number, next: GamepadButton[]) {
  const f = fingers.get(id)
  if (!f) return
  for (const b of [...f.held]) if (!next.includes(b)) { f.held.delete(b); up(b, id) }
  for (const b of next) if (!f.held.has(b)) { f.held.add(b); down(b, id) }
}

function onClusterDown(e: PointerEvent, cluster: Cluster) {
  e.preventDefault()
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture?.(e.pointerId)
  fingers.set(e.pointerId, { cluster, held: new Set() })
  setHeld(e.pointerId, hit(cluster, el, e.clientX, e.clientY))
}
function onClusterMove(e: PointerEvent) {
  const f = fingers.get(e.pointerId)
  if (!f) return
  setHeld(e.pointerId, hit(f.cluster, e.currentTarget as HTMLElement, e.clientX, e.clientY))
}
function onClusterUp(e: PointerEvent) {
  if (!fingers.has(e.pointerId)) return
  setHeld(e.pointerId, [])
  fingers.delete(e.pointerId)
}

// Single buttons (shoulders, start/select)
function onButtonDown(e: PointerEvent, b: GamepadButton) {
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  down(b, e.pointerId)
}
function onButtonUp(e: PointerEvent, b: GamepadButton) {
  up(b, e.pointerId)
}
function onKey(e: KeyboardEvent, b: GamepadButton, isDown: boolean) {
  if (e.key !== ' ' && e.key !== 'Enter') return
  e.preventDefault()
  if (isDown) { if (!e.repeat) down(b, 'key') } else up(b, 'key')
}

// ── Sticks ───────────────────────────────────────────────────────────────

type StickId = 'left' | 'right'
const sticks = reactive<Record<StickId, GamepadStick>>({
  left: { x: 0, y: 0, magnitude: 0, angle: 0 },
  right: { x: 0, y: 0, magnitude: 0, angle: 0 },
})
const knobEls: Partial<Record<StickId, HTMLElement>> = {}
const stickPointer: Partial<Record<StickId, number>> = {}
const knobAnims: Partial<Record<StickId, Animation>> = {}
const keyDirs: Record<StickId, Set<string>> = { left: new Set(), right: new Set() }

/** Writes a raw offset (-1…1 of the radius) to the knob and emits the dead-zoned value */
function setStick(id: StickId, rx: number, ry: number) {
  let m = Math.hypot(rx, ry)
  if (m > 1) { rx /= m; ry /= m; m = 1 }
  const knob = knobEls[id]
  if (knob) knob.style.transform = `translate(${rx * 50}%, ${ry * 50}%)`
  const dz = Math.min(0.9, Math.max(0, props.deadZone))
  const mag = m <= dz ? 0 : (m - dz) / (1 - dz)
  const k = m ? mag / m : 0
  const round = (v: number) => Math.round(v * 1000) / 1000 || 0
  const value: GamepadStick = {
    x: round(rx * k),
    y: round(ry * k),
    magnitude: round(mag),
    angle: mag ? Math.round(((Math.atan2(ry, rx) * 180) / Math.PI + 360) % 360) : 0,
  }
  const s = sticks[id]
  if (s.x === value.x && s.y === value.y) return
  Object.assign(s, value)
  emit('stick', { stick: id, value: { ...value } })
}

function stickFrom(e: PointerEvent, id: StickId) {
  const el = e.currentTarget as HTMLElement
  const r = el.getBoundingClientRect()
  const radius = r.width / 2
  setStick(id, (e.clientX - (r.left + radius)) / radius, (e.clientY - (r.top + radius)) / radius)
}

function onStickDown(e: PointerEvent, id: StickId) {
  if (stickPointer[id] !== undefined) return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  stickPointer[id] = e.pointerId
  knobAnims[id]?.cancel()
  stickFrom(e, id)
  if (props.haptics) haptic('segmentTick')
}
function onStickMove(e: PointerEvent, id: StickId) {
  if (stickPointer[id] === e.pointerId) stickFrom(e, id)
}
function onStickUp(e: PointerEvent, id: StickId) {
  if (stickPointer[id] !== e.pointerId) return
  stickPointer[id] = undefined
  release(id)
}

/** Back to the center on a spring (the value reads 0 right away) */
function release(id: StickId) {
  const knob = knobEls[id]
  const from = knob ? /translate\(([-\d.]+)%, ([-\d.]+)%\)/.exec(knob.style.transform) : null
  setStick(id, 0, 0)
  if (!knob || !from || shouldReduceMotion()) return
  const fx = Number(from[1])
  const fy = Number(from[2])
  const samples = sampleSpring(1, 0, 0, FAST_SPATIAL, 0.002)
  knobAnims[id] = playSamples(knob, samples, (v) => ({ transform: `translate(${fx * v}%, ${fy * v}%)` })) ?? undefined
}

function onStickKey(e: KeyboardEvent, id: StickId, isDown: boolean) {
  const dirs: Record<string, true> = { ArrowUp: true, ArrowDown: true, ArrowLeft: true, ArrowRight: true }
  if (!dirs[e.key]) return
  e.preventDefault()
  const set = keyDirs[id]
  if (isDown) set.add(e.key)
  else set.delete(e.key)
  const x = (set.has('ArrowRight') ? 1 : 0) - (set.has('ArrowLeft') ? 1 : 0)
  const y = (set.has('ArrowDown') ? 1 : 0) - (set.has('ArrowUp') ? 1 : 0)
  if (!x && !y) release(id)
  else setStick(id, x, y)
}

onBeforeUnmount(() => {
  for (const id of ['left', 'right'] as const) knobAnims[id]?.cancel()
})

const BUTTON_COLORS: Record<'a' | 'b' | 'x' | 'y', string> = { a: 'text-primary', b: 'text-error', x: 'text-tertiary', y: 'text-secondary' }
const DPAD: { b: GamepadButton; icon: string; cls: string }[] = [
  { b: 'up', icon: 'arrow_drop_up', cls: 'left-1/3 top-0 h-[38%] w-1/3 rounded-t-lg' },
  { b: 'down', icon: 'arrow_drop_down', cls: 'bottom-0 left-1/3 h-[38%] w-1/3 rounded-b-lg' },
  { b: 'left', icon: 'arrow_left', cls: 'left-0 top-1/3 h-1/3 w-[38%] rounded-l-lg' },
  { b: 'right', icon: 'arrow_right', cls: 'right-0 top-1/3 h-1/3 w-[38%] rounded-r-lg' },
]
const buttonName = (b: GamepadButton) => {
  const names: Record<GamepadButton, string> = {
    a: 'A', b: 'B', x: 'X', y: 'Y', l: 'L', r: 'R', start: t.gamepadStart, select: t.gamepadSelect,
    up: t.gamepadUp, down: t.gamepadDown, left: t.gamepadLeft, right: t.gamepadRight,
  }
  return names[b]
}

defineExpose({
  /** Everything at once, for a game loop: the sticks and the buttons held */
  state: () => ({ left: { ...sticks.left }, right: { ...sticks.right }, buttons: new Set(pressed) }),
  /** Whether a button is held */
  isPressed: (b: GamepadButton) => pressed.has(b),
})
</script>

<template>
  <div
    class="m3-virtual-gamepad select-none [-webkit-touch-callout:none]"
    dir="ltr"
    role="group"
    :aria-label="label ?? t.gamepadLabel"
    @contextmenu.prevent
  >
    <!-- Shoulders -->
    <div v-if="shoulders" class="mb-3 flex justify-between gap-4">
      <button
        v-for="b in (['l', 'r'] as const)"
        :key="b"
        type="button"
        class="relative h-10 w-24 touch-none overflow-hidden rounded-full bg-surface-container-highest text-title-small text-on-surface outline-none transition-transform duration-75 focus-visible:outline-3 focus-visible:outline-secondary"
        :class="pressed.has(b) ? 'scale-95 !bg-secondary-container' : ''"
        :style="{ width: `${Math.round(96 * scale)}px` }"
        :aria-label="buttonName(b)"
        :aria-pressed="pressed.has(b)"
        :data-button="b"
        @pointerdown="onButtonDown($event, b)"
        @pointerup="onButtonUp($event, b)"
        @pointercancel="onButtonUp($event, b)"
        @keydown="onKey($event, b, true)"
        @keyup="onKey($event, b, false)"
      >{{ buttonName(b) }}</button>
    </div>

    <div class="flex items-end justify-between gap-4">
      <!-- Left: joystick or D-pad -->
      <div
        v-if="left === 'joystick'"
        role="slider"
        tabindex="0"
        :aria-label="t.gamepadLeftStick"
        :aria-valuetext="`${sticks.left.x}, ${sticks.left.y}`"
        class="relative shrink-0 touch-none rounded-full bg-surface-container-highest shadow-[inset_0_0_0_2px_var(--color-outline-variant)] outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
        :style="{ width: `${stickSize}px`, height: `${stickSize}px` }"
        data-stick="left"
        @pointerdown="onStickDown($event, 'left')"
        @pointermove="onStickMove($event, 'left')"
        @pointerup="onStickUp($event, 'left')"
        @pointercancel="onStickUp($event, 'left')"
        @keydown="onStickKey($event, 'left', true)"
        @keyup="onStickKey($event, 'left', false)"
      >
        <span aria-hidden="true" class="pointer-events-none absolute inset-[30%] rounded-full border border-dashed border-outline-variant" />
        <span
          :ref="(el) => (knobEls.left = (el as HTMLElement) ?? undefined)"
          aria-hidden="true"
          class="pointer-events-none absolute inset-[25%] rounded-full bg-primary shadow-elevation-2"
          :class="sticks.left.magnitude ? 'bg-primary' : 'bg-primary/85'"
          data-knob
        />
      </div>
      <div
        v-else-if="left === 'dpad'"
        class="relative shrink-0 touch-none"
        :style="{ width: `${stickSize}px`, height: `${stickSize}px` }"
        data-dpad
        @pointerdown="onClusterDown($event, 'dpad')"
        @pointermove="onClusterMove"
        @pointerup="onClusterUp"
        @pointercancel="onClusterUp"
      >
        <button
          v-for="d in DPAD"
          :key="d.b"
          type="button"
          tabindex="0"
          class="absolute grid place-items-center bg-surface-container-highest text-on-surface outline-none focus-visible:z-10 focus-visible:outline-3 focus-visible:outline-secondary"
          :class="[d.cls, pressed.has(d.b) ? '!bg-secondary-container text-on-secondary-container' : '']"
          :aria-label="buttonName(d.b)"
          :aria-pressed="pressed.has(d.b)"
          :data-button="d.b"
          @keydown="onKey($event, d.b, true)"
          @keyup="onKey($event, d.b, false)"
        ><MIcon :name="d.icon" :size="Math.round(30 * scale)" /></button>
        <span aria-hidden="true" class="pointer-events-none absolute inset-1/3 bg-surface-container-highest" />
      </div>
      <span v-else />

      <!-- Middle: select and start -->
      <div v-if="menu" class="mb-2 flex gap-3">
        <button
          v-for="b in (['select', 'start'] as const)"
          :key="b"
          type="button"
          class="flex h-7 touch-none items-center rounded-full bg-surface-container-high px-3 text-label-small uppercase tracking-wide text-on-surface-variant outline-none focus-visible:outline-3 focus-visible:outline-secondary"
          :class="pressed.has(b) ? '!bg-secondary-container text-on-secondary-container' : ''"
          :aria-pressed="pressed.has(b)"
          :data-button="b"
          @pointerdown="onButtonDown($event, b)"
          @pointerup="onButtonUp($event, b)"
          @pointercancel="onButtonUp($event, b)"
          @keydown="onKey($event, b, true)"
          @keyup="onKey($event, b, false)"
        >{{ buttonName(b) }}</button>
      </div>

      <!-- Right: face buttons and an optional second stick -->
      <div class="flex items-end gap-4">
        <div
          v-if="rightStick"
          role="slider"
          tabindex="0"
          :aria-label="t.gamepadRightStick"
          :aria-valuetext="`${sticks.right.x}, ${sticks.right.y}`"
          class="relative shrink-0 touch-none rounded-full bg-surface-container-highest shadow-[inset_0_0_0_2px_var(--color-outline-variant)] outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
          :style="{ width: `${Math.round(stickSize * 0.8)}px`, height: `${Math.round(stickSize * 0.8)}px` }"
          data-stick="right"
          @pointerdown="onStickDown($event, 'right')"
          @pointermove="onStickMove($event, 'right')"
          @pointerup="onStickUp($event, 'right')"
          @pointercancel="onStickUp($event, 'right')"
          @keydown="onStickKey($event, 'right', true)"
          @keyup="onStickKey($event, 'right', false)"
        >
          <span
            :ref="(el) => (knobEls.right = (el as HTMLElement) ?? undefined)"
            aria-hidden="true"
            class="pointer-events-none absolute inset-[25%] rounded-full bg-tertiary shadow-elevation-2"
            data-knob
          />
        </div>
        <div
          v-if="faceButtons.length"
          class="relative shrink-0 touch-none"
          :style="{ width: `${faceSize * 3}px`, height: `${faceSize * 3}px` }"
          data-face
          @pointerdown="onClusterDown($event, 'face')"
          @pointermove="onClusterMove"
          @pointerup="onClusterUp"
          @pointercancel="onClusterUp"
        >
          <button
            v-for="b in faceButtons"
            :key="b"
            type="button"
            class="absolute grid place-items-center rounded-full bg-surface-container-highest text-title-large font-bold shadow-elevation-1 outline-none transition-transform duration-75 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary"
            :class="[BUTTON_COLORS[b], pressed.has(b) ? 'scale-90 !bg-secondary-container shadow-none' : '']"
            :style="{
              width: `${faceSize}px`, height: `${faceSize}px`,
              left: `${faceSize + facePos(b)[0] * faceSize}px`, top: `${faceSize + facePos(b)[1] * faceSize}px`,
            }"
            :aria-label="buttonName(b)"
            :aria-pressed="pressed.has(b)"
            :data-button="b"
            @keydown="onKey($event, b, true)"
            @keyup="onKey($event, b, false)"
          >
            <slot name="button" :button="b" :pressed="pressed.has(b)">{{ buttonName(b) }}</slot>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
@layer base {
  .m3-virtual-gamepad {
    display: block;
    width: 100%;
    touch-action: manipulation;
  }
}
</style>
