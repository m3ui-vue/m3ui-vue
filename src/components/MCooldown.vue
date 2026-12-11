<script setup lang="ts">
/**
 * MCooldown — a game ability button with a cooldown: pressing it uses the ability (`trigger`), then a shade sweeps
 * clockwise off the icon while the seconds left count down in the middle, and the button flashes when it's ready
 * again. With `maxCharges` it holds several uses that recharge one at a time (the count sits in a corner). While
 * it can't be used it stays focusable, with `aria-disabled`. The sweep plays as a Web Animation of transforms, so the
 * compositor runs it; with reduced motion it steps once per second instead. `listenHotkey` makes the `hotkey` press it
 * from anywhere on the page (not while typing in a field), and `beforeTrigger` can refuse a press (no mana, out of
 * range): the button shakes and announces it, and stays in the tab order, unlike `disabled`.
 *
 * @slot default The ability's icon or image (replaces `icon`)
 * @slot hotkey The key hint in the top corner (replaces `hotkey`), e.g. a key cap of your own
 * @event trigger Emitted when the ability is used (a press while it has a charge, or `trigger()`), with the charges left
 * @event ready Emitted when a charge comes back, with the charges it now has
 * @event update:charges Emitted when the charges change (v-model:charges)
 * @event update:cooling Emitted when a recharge starts or the last one ends (v-model:cooling)
 * @event refuse Emitted when `beforeTrigger` refuses a press, with the charges it has
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MIcon from './MIcon.vue'
import { formatMessage, useLocale } from '../composables/useLocale'
import { shouldReduceMotion } from '../composables/motion'
import { resolveColor } from '../composables/_gameMotion'
import { comboHasModifier, isTypingTarget, matchesCombo, parseCombo } from '../composables/_hotkeys'

const props = withDefaults(
  defineProps<{
    /** What the ability is, for screen readers (and the ready announcement) */
    label: string
    /** Material Symbol name of the ability's icon */
    icon?: string
    /** Cooldown of one charge, in ms */
    duration?: number
    /** Uses it holds when fully charged; above 1 the count shows in a corner */
    maxCharges?: number
    /** Uses it has now (v-model:charges); unset, it starts full */
    charges?: number
    /** True while a charge is recharging (v-model:cooling); setting it true starts a cooldown, false resets */
    cooling?: boolean
    /** Key hint shown in the top corner (e.g. "Q") */
    hotkey?: string
    /** Edge in px */
    size?: number
    /** Fill: an M3 role or any CSS color */
    color?: string
    /** Corner shape */
    shape?: 'rounded' | 'circle'
    /** Shows the seconds left in the middle while it can't be used */
    showTime?: boolean
    /** Turns the button off entirely (not focusable), unlike a cooldown */
    disabled?: boolean
    /** Presses the button when `hotkey` (e.g. "Q", "Shift+Q") is pressed anywhere on the page, except while typing in a field */
    listenHotkey?: boolean
    /** Asked before each use that has a charge, with the charges it has; false refuses it (a shake and an announcement) */
    beforeTrigger?: (charges: number) => boolean
  }>(),
  {
    duration: 5000, maxCharges: 1, charges: undefined, cooling: undefined, size: 56, color: 'secondary-container',
    shape: 'rounded', showTime: true, disabled: false, listenHotkey: false, beforeTrigger: undefined,
  },
)

const emit = defineEmits<{
  trigger: [charges: number]
  ready: [charges: number]
  'update:charges': [charges: number]
  'update:cooling': [cooling: boolean]
  refuse: [charges: number]
}>()

const locale = useLocale()
const max = computed(() => Math.max(1, Math.floor(props.maxCharges)))
const clampCharges = (n: number) => Math.min(max.value, Math.max(0, Math.floor(n)))

const count = ref(clampCharges(props.charges ?? props.maxCharges))
const recharging = ref(false)
/** Ms left on the running recharge, refreshed when the shown number changes (not every frame) */
const remaining = ref(0)
const ready = computed(() => count.value > 0)
const fill = computed(() => resolveColor(props.color)!)

const rootEl = ref<HTMLButtonElement>()
const rightRotor = ref<HTMLElement>()
const leftRotor = ref<HTMLElement>()
const flashEl = ref<HTMLElement>()
const announcement = ref('')

let endsAt = 0
let doneTimer: ReturnType<typeof setTimeout> | undefined
let tickTimer: ReturnType<typeof setTimeout> | undefined
let anims: Animation[] = []
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function setCount(n: number) {
  if (n === count.value) return
  count.value = n
  emit('update:charges', n)
}
function setRecharging(v: boolean) {
  if (v === recharging.value) return
  recharging.value = v
  emit('update:cooling', v)
}

/*
 * The sweep: the shade is two halves, each a half-disc inside a clip of one half of the button. The right one turns
 * 0→180° over the first half of the cooldown (uncovering the right side clockwise from 12 o'clock), then the left one
 * 0→180° over the second half. Only transforms change, so the compositor plays it.
 */
const rotorAngles = (progress: number) => [Math.min(progress, 0.5) * 360, Math.max(progress - 0.5, 0) * 360] as const
function writeRotors(progress: number) {
  const [r, l] = rotorAngles(progress)
  if (rightRotor.value) rightRotor.value.style.transform = `rotate(${r}deg)`
  if (leftRotor.value) leftRotor.value.style.transform = `rotate(${l}deg)`
}
function stopSweep() {
  anims.forEach((a) => a.cancel())
  anims = []
}
function playSweep() {
  stopSweep()
  const total = props.duration
  const left = Math.max(0, endsAt - now())
  if (shouldReduceMotion() || total <= 0) return writeRotors(1 - left / Math.max(1, total))
  // End state inline, the animation over it (it ends exactly there, nothing jumps)
  writeRotors(1)
  const opts: KeyframeAnimationOptions = { duration: total, easing: 'linear' }
  const right = rightRotor.value?.animate?.(
    [{ transform: 'rotate(0deg)', offset: 0 }, { transform: 'rotate(180deg)', offset: 0.5 }, { transform: 'rotate(180deg)', offset: 1 }], opts)
  const leftA = leftRotor.value?.animate?.(
    [{ transform: 'rotate(0deg)', offset: 0 }, { transform: 'rotate(0deg)', offset: 0.5 }, { transform: 'rotate(180deg)', offset: 1 }], opts)
  for (const a of [right, leftA]) {
    if (!a) continue
    a.currentTime = total - left
    a.finished.catch(() => {})
    anims.push(a)
  }
}

// The number in the middle changes every second (every tenth under one second, every minute above one): wake up
// then, not every frame
function tick() {
  clearTimeout(tickTimer)
  if (!recharging.value) return
  const left = Math.max(0, endsAt - now())
  remaining.value = left
  if (shouldReduceMotion()) writeRotors(1 - left / Math.max(1, props.duration))
  const step = left < 1000 ? 100 : left < 60000 ? 1000 : 60000
  let delay = (left % step) || step
  // Crossing into the finer step (60s → seconds, 1s → tenths) happens sooner than a whole coarse step
  const floor = step === 100 ? 0 : step
  if (floor && left - delay < floor) delay = Math.max(1, left - floor + 1)
  tickTimer = setTimeout(tick, delay)
}

function beginRecharge(ms = props.duration) {
  clearTimeout(doneTimer)
  const left = Math.max(0, Math.min(ms, props.duration))
  endsAt = now() + left
  setRecharging(true)
  playSweep()
  tick()
  doneTimer = setTimeout(rechargeDone, left)
}

function rechargeDone() {
  clearTimeout(doneTimer)
  setCount(Math.min(max.value, count.value + 1))
  emit('ready', count.value)
  if (count.value === 1) {
    flash()
    announcement.value = formatMessage(locale.cooldownReadyAnnounce, { label: props.label }, locale.lang)
  }
  if (count.value < max.value) beginRecharge()
  else stopRecharge()
}

function stopRecharge() {
  clearTimeout(doneTimer)
  clearTimeout(tickTimer)
  stopSweep()
  remaining.value = 0
  setRecharging(false)
}

function flash() {
  const el = flashEl.value
  const root = rootEl.value
  if (!el?.animate) return
  el.animate([{ opacity: 0 }, { opacity: 0.5, offset: 0.25 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' }).finished.catch(() => {})
  if (!shouldReduceMotion() && root?.animate) {
    root.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)', offset: 0.3 }, { transform: 'scale(1)' }], {
      duration: 450, easing: 'cubic-bezier(0.2, 0, 0, 1)',
    }).finished.catch(() => {})
  }
}

let shakeAnim: Animation | undefined
/** `beforeTrigger` said no: a short shake (a flash under reduced motion) and an announcement */
function refuse() {
  emit('refuse', count.value)
  announcement.value = formatMessage(locale.cooldownRefused, { label: props.label }, locale.lang)
  const root = rootEl.value
  if (!root?.animate) return
  shakeAnim?.cancel()
  shakeAnim = shouldReduceMotion()
    ? flashEl.value?.animate?.([{ opacity: 0 }, { opacity: 0.3, offset: 0.3 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' })
    : root.animate(
      [0, -4, 4, -3, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 320, easing: 'ease-out' },
    )
  shakeAnim?.finished.catch(() => {})
}

/** Uses the ability: takes a charge, starts recharging and emits `trigger`. False when it has no charge or `beforeTrigger` refuses */
function trigger(): boolean {
  if (props.disabled || count.value === 0) return false
  if (props.beforeTrigger && !props.beforeTrigger(count.value)) {
    refuse()
    return false
  }
  setCount(count.value - 1)
  announcement.value = ''
  if (!recharging.value) beginRecharge()
  emit('trigger', count.value)
  return true
}

/**
 * Puts it on cooldown without emitting `trigger` (the server says it was used): takes a charge if it has one and,
 * with `remaining` (ms), restarts the running recharge to end that far from now
 */
function start(remaining?: number) {
  if (count.value > 0) setCount(count.value - 1)
  if (!recharging.value || remaining != null) beginRecharge(remaining ?? props.duration)
}

/** Ends any cooldown and fills every charge, without the ready flash */
function reset() {
  stopRecharge()
  setCount(max.value)
}

watch(() => props.charges, (v) => {
  if (v == null) return
  const n = clampCharges(v)
  if (n !== count.value) count.value = n
  if (n < max.value && !recharging.value) beginRecharge()
  else if (n >= max.value && recharging.value) stopRecharge()
})
watch(max, (m) => {
  if (count.value > m) setCount(m)
  if (count.value < m && !recharging.value) beginRecharge()
  else if (count.value >= m && recharging.value) stopRecharge()
})
watch(() => props.cooling, (v) => {
  if (v == null || v === recharging.value) return
  if (v) start()
  else reset()
})

onMounted(() => {
  if (props.cooling && !recharging.value) start()
  else if (count.value < max.value) beginRecharge()
})
onBeforeUnmount(() => {
  clearTimeout(doneTimer)
  clearTimeout(tickTimer)
  stopSweep()
  shakeAnim?.cancel()
})

// ── listenHotkey ─────────────────────────────────────────────────────────
const hotkeyCombo = computed(() => (props.listenHotkey && props.hotkey?.trim() ? parseCombo(props.hotkey) : null))
function onWindowKeydown(e: KeyboardEvent) {
  const combo = hotkeyCombo.value
  if (!combo || e.defaultPrevented || props.disabled) return
  if (isTypingTarget(e.target) && !comboHasModifier(combo, true)) return
  if (!matchesCombo(combo, e)) return
  e.preventDefault()
  // Holding the key down doesn't fire it again (nor shake again)
  if (e.repeat) return
  trigger()
}
watch(hotkeyCombo, (combo, _, onCleanup) => {
  if (!combo || typeof window === 'undefined') return
  window.addEventListener('keydown', onWindowKeydown)
  onCleanup(() => window.removeEventListener('keydown', onWindowKeydown))
}, { immediate: true })

function onClick() {
  trigger()
}

defineExpose({ trigger, start, reset, charges: count, cooling: recharging })

const timeText = computed(() => {
  const ms = remaining.value
  if (ms <= 0) return ''
  if (ms < 1000) return (Math.ceil(ms / 100) / 10).toLocaleString(locale.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  if (ms < 60000) return String(Math.ceil(ms / 1000))
  return formatMessage(locale.cooldownMinutes, { minutes: Math.ceil(ms / 60000) }, locale.lang)
})
const status = computed(() => {
  const parts: string[] = []
  if (ready.value) parts.push(locale.cooldownReady)
  else parts.push(formatMessage(locale.cooldownRemaining, { seconds: Math.ceil(remaining.value / 1000) }, locale.lang))
  if (max.value > 1) parts.push(formatMessage(locale.cooldownCharges, { count: count.value, max: max.value }, locale.lang))
  return parts.join(', ')
})
const ariaLabel = computed(() => (props.hotkey ? `${props.label} (${props.hotkey}). ${status.value}` : `${props.label}. ${status.value}`))
const radius = computed(() => (props.shape === 'circle' ? '9999px' : `${Math.round(props.size * 0.25)}px`))
</script>

<template>
  <button
    ref="rootEl"
    type="button"
    class="m3-cooldown group relative isolate inline-flex shrink-0 items-center justify-center overflow-hidden outline-offset-2 focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-secondary"
    :class="[disabled ? 'cursor-default opacity-[0.38]' : ready ? 'cursor-pointer' : 'cursor-not-allowed']"
    :style="{ width: `${size}px`, height: `${size}px`, borderRadius: radius, background: fill.fill, color: fill.text }"
    :disabled="disabled"
    :aria-disabled="!disabled && !ready ? 'true' : undefined"
    :aria-label="ariaLabel"
    :aria-keyshortcuts="hotkey || undefined"
    :data-ready="ready ? '' : undefined"
    @click="onClick"
  >
    <!-- Icon or custom content -->
    <span class="pointer-events-none relative flex size-full items-center justify-center" aria-hidden="true">
      <slot>
        <MIcon v-if="icon" :name="icon" :size="Math.round(size * 0.5)" filled />
      </slot>
    </span>

    <!-- State layer -->
    <span
      v-if="!disabled && ready"
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 bg-current opacity-0 transition-opacity duration-150 group-hover:opacity-[0.08] group-active:opacity-[0.12] group-focus-visible:opacity-[0.12]"
    />

    <!-- Sweep: dark while it can't be used, lighter while further charges recharge -->
    <span
      v-show="recharging"
      aria-hidden="true"
      class="pointer-events-none absolute inset-0"
      :class="ready ? 'opacity-40' : 'opacity-100'"
      data-cooldown-sweep
    >
      <!-- A clock: physical in either direction -->
      <span class="absolute inset-y-0 w-1/2 overflow-hidden" style="left: 50%">
        <span ref="rightRotor" class="m3-cooldown-rotor absolute" style="left: -150%; width: 300%; top: -25%; height: 150%; background: linear-gradient(to right, transparent 50%, var(--m3-cooldown-shade) 50%)" />
      </span>
      <span class="absolute inset-y-0 w-1/2 overflow-hidden" style="left: 0">
        <span ref="leftRotor" class="m3-cooldown-rotor absolute" style="left: -50%; width: 300%; top: -25%; height: 150%; background: linear-gradient(to right, var(--m3-cooldown-shade) 50%, transparent 50%)" />
      </span>
    </span>

    <!-- Seconds left -->
    <span
      v-if="showTime && !ready && timeText"
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 flex items-center justify-center font-medium tabular-nums text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]"
      :style="{ fontSize: `${Math.max(12, Math.round(size * (timeText.length > 3 ? 0.26 : 0.34)))}px` }"
      data-cooldown-time
    >{{ timeText }}</span>

    <!-- Ready flash -->
    <span ref="flashEl" aria-hidden="true" class="pointer-events-none absolute inset-0 bg-current opacity-0" />

    <!-- Hotkey -->
    <span
      v-if="$slots.hotkey || hotkey"
      aria-hidden="true"
      class="pointer-events-none absolute top-0.5 start-1 text-label-small font-medium leading-none [text-shadow:0_0_2px_var(--color-surface)]"
      data-cooldown-hotkey
    >
      <slot name="hotkey">{{ hotkey }}</slot>
    </span>

    <!-- Charges -->
    <span
      v-if="max > 1"
      aria-hidden="true"
      class="pointer-events-none absolute bottom-0.5 end-1 min-w-4 rounded-full bg-inverse-surface px-1 text-center text-label-small font-medium leading-4 tabular-nums text-inverse-on-surface"
      data-cooldown-charges
    >{{ count }}</span>

    <span class="sr-only" aria-live="polite">{{ announcement }}</span>
  </button>
</template>

<style>
@layer base {
  .m3-cooldown {
    border: 0;
    padding: 0;
    --m3-cooldown-shade: color-mix(in srgb, var(--color-scrim) 62%, transparent);
  }
}
.m3-cooldown-rotor {
  transform-origin: 50% 50%;
}
</style>
