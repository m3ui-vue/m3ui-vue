import { FAST_EFFECTS } from './_useSpring'
import { playSamples, sampleSpring } from './_springAnimation'
import { shouldReduceMotion } from './motion'

/*
 * Internal: the inset focus ring's exit (createM3UI({ focusRing: 'inset' }), theme.css). The ring grows in with a
 * CSS animation (m3-focus-ring-in) while :focus-visible matches, but CSS can't animate a rule that stops matching,
 * and Compose shrinks it back out (ripple's animatedFocusRingInterpolation → 0 with motionScheme.fastEffectsSpec).
 * So: on focusin, note the elements running m3-focus-ring-in (the ring may sit on another element than the focused
 * one: a peer, a group child, a :has() container) and their colors; on focusout, play the shrink on each as a Web
 * Animation, written out in full since the CSS rule no longer applies. An element that keeps its ring (a
 * `within` container whose focus moved inside it) gets its exit cancelled on the next focusin.
 */

const RING = 'm3-focus-ring-in'
const OUTER = 2 // outer stroke width (dp); inset 0
const INNER = 4 // inner stroke reaches 1dp + 3dp in

interface Ring {
  outer: string
  inner: string
  border: number
  /** The element's own box-shadow layers under the ring (elevation) */
  base: string
}

let shown = new Map<Element, Ring>()
const exits = new Map<Element, Animation>()

/** Splits a computed box-shadow list on its top-level commas */
function layers(value: string): string[] {
  const out: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < value.length; i++) {
    const c = value[i]
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ',' && depth === 0) { out.push(value.slice(start, i).trim()); start = i + 1 }
  }
  const last = value.slice(start).trim()
  if (last) out.push(last)
  return out
}

function capture(el: Element): Ring {
  const cs = getComputedStyle(el)
  const shadow = cs.boxShadow && cs.boxShadow !== 'none' ? layers(cs.boxShadow) : []
  // The ring's inner stroke is the first layer: its color is what comes before the first length
  const innerColor = shadow[0]?.match(/^(.*?)\s+-?[\d.]+px/)?.[1]
  return {
    outer: cs.outlineColor || 'var(--color-secondary)',
    inner: innerColor || 'var(--m3-focus-ring-inner-color, var(--color-on-secondary))',
    border: parseFloat(cs.getPropertyValue('--m3-inset-ring-border')) || 0,
    base: shadow.slice(1).join(', '),
  }
}

function ringTargets(): Element[] {
  if (typeof document.getAnimations !== 'function') return []
  const out: Element[] = []
  for (const a of document.getAnimations()) {
    if ((a as CSSAnimation).animationName !== RING) continue
    const target = (a.effect as KeyframeEffect | null)?.target
    if (target) out.push(target)
  }
  return out
}

function onFocusIn(e: FocusEvent) {
  const el = e.target as Element | null
  if (!el?.closest?.('[data-m3-focus="inset"]')) { shown = new Map(); return }
  const next = new Map<Element, Ring>()
  for (const target of ringTargets()) {
    exits.get(target)?.cancel()
    exits.delete(target)
    next.set(target, shown.get(target) ?? capture(target))
  }
  shown = next
}

function onFocusOut() {
  const prev = shown
  shown = new Map()
  if (!prev.size || shouldReduceMotion()) return
  const samples = sampleSpring(1, 0, 0, FAST_EFFECTS, 0.002)
  for (const [el, ring] of prev) {
    if (!el.isConnected) continue
    exits.get(el)?.cancel()
    const anim = playSamples(el, samples, (t) => {
      const k = Math.max(0, t)
      return {
        outlineStyle: 'solid',
        outlineColor: ring.outer,
        outlineWidth: `${OUTER * k}px`,
        outlineOffset: `${-OUTER * k}px`,
        boxShadow: `inset 0 0 0 ${Math.max(0, INNER - ring.border) * k}px ${ring.inner}${ring.base ? `, ${ring.base}` : ''}`,
      }
    })
    if (!anim) continue
    exits.set(el, anim)
    anim.finished.then(() => { if (exits.get(el) === anim) exits.delete(el) }, () => {})
  }
}

let installed = false

/** Listens on the document once; does nothing outside a `data-m3-focus="inset"` subtree */
export function installFocusRingExit() {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('focusin', onFocusIn, true)
  document.addEventListener('focusout', onFocusOut, true)
}
