/**
 * What MProgressBar and MCircleProgressBar share: color roles, the wavy amplitude rule and its animation, and
 * the progress-indicator motion constants of androidx ProgressIndicator.kt / WavyProgressIndicator.kt.
 */
import { cubicBezier, motionEasings } from './motion'

export type ProgressAmplitude = number | ((progress: number) => number)

const ROLES = ['primary', 'secondary', 'tertiary', 'error']

/** An M3 role (`primary`, `*-container`, …) as its CSS variable, any other string as a CSS color */
export const roleOr = (c: string) => (ROLES.includes(c) || c.endsWith('-container') ? `var(--color-${c})` : c)

/**
 * Indicator and track colors. ProgressIndicatorTokens: ActiveIndicatorColor = Primary, TrackColor =
 * SecondaryContainer. The other roles (our plus) pair with their own container; a CSS color with itself at 24%.
 */
export function progressColors(color: string, trackColor?: string) {
  const bar = roleOr(color)
  const track = trackColor
    ? roleOr(trackColor)
    : color === 'primary'
      ? 'var(--color-secondary-container)'
      : ROLES.includes(color)
        ? `var(--color-${color}-container)`
        : `color-mix(in srgb, ${color} 24%, transparent)`
  return { bar, track }
}

/** WavyProgressIndicatorDefaults.indicatorAmplitude: flat up to 10% and from 95% on, full wave in between */
export const indicatorAmplitude = (progress: number) => (progress <= 0.1 || progress >= 0.95 ? 0 : 1)

/** The amplitude (0–1) for a progress (0–1, NaN while indeterminate); NaN or an unset prop resolve like Compose */
export function targetAmplitude(amplitude: ProgressAmplitude | undefined, progress: number): number {
  const v = typeof amplitude === 'number' ? amplitude : (amplitude ?? indicatorAmplitude)(progress)
  return Number.isNaN(v) ? 1 : Math.min(1, Math.max(0, v))
}

export const standardEasing = cubicBezier(...motionEasings.standard)
export const emphasizedAccelerate = cubicBezier(...motionEasings.emphasizedAccelerate)
export const emphasizedDecelerate = cubicBezier(...motionEasings.emphasizedDecelerate)

/**
 * The amplitude tween: DurationLong2 (500ms), Standard easing growing (IncreasingAmplitudeAnimationSpec),
 * EmphasizedAccelerate shrinking (DecreasingAmplitudeAnimationSpec). Plain state, stepped from a rAF tick.
 */
export class AmplitudeTween {
  value = 0
  target = -1
  private from = 0
  private t0 = -1
  private ease = standardEasing
  snap(v: number) { this.value = v; this.target = v; this.t0 = -1 }
  step(target: number, now: number): number {
    if (this.target < 0) this.snap(target)
    else if (target !== this.target) {
      this.from = this.value
      this.ease = this.value < target ? standardEasing : emphasizedAccelerate
      this.target = target
      this.t0 = now
    }
    if (this.t0 >= 0) {
      const t = Math.min(1, (now - this.t0) / 500)
      this.value = this.from + (this.target - this.from) * this.ease(t)
      if (t >= 1) this.t0 = -1
    }
    return this.value
  }
}
