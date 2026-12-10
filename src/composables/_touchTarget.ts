// M3's minimum touch target (minimumInteractiveComponentSize, 48dp) as Tailwind classes: on a touch screen
// (pointer: coarse) an invisible ::after box centered on the element, at least 48px each way, that takes the tap
// for it. Not with a mouse, where it would only widen the hover and overlap neighbors. The element must be
// positioned and must not clip (no overflow-hidden on it or a parent between it and the box): MButton and
// MIconButton write the same classes inline.
export const TOUCH_TARGET =
  "pointer-coarse:after:content-[''] pointer-coarse:after:absolute pointer-coarse:after:left-1/2 pointer-coarse:after:top-1/2 " +
  'pointer-coarse:after:-translate-x-1/2 pointer-coarse:after:-translate-y-1/2 pointer-coarse:after:size-full ' +
  'pointer-coarse:after:min-h-12 pointer-coarse:after:min-w-12'

/**
 * M3's minimum interactive size taking layout room, as Compose's `Modifier.minimumInteractiveComponentSize()`: put
 * `MIN_INTERACTIVE` (or `MIN_INTERACTIVE_BLOCK`, height only, for elements whose width follows their content) on
 * the element and bind `minInteractiveVars(...)` in its style. theme.css turns them into a margin that makes the
 * element take at least `--m3-min-interactive-size` (48px) each way, its box centered. `restW`/`restH` are the room
 * it takes with the minimum turned off, when that isn't its box (a box with negative margins)
 */
export const MIN_INTERACTIVE = 'm3-min-interactive'
export const MIN_INTERACTIVE_BLOCK = 'm3-min-interactive-block'

export function minInteractiveVars(
  w: number | null,
  h: number,
  rest?: { w?: number; h?: number },
): Record<string, string> {
  const vars: Record<string, string> = { '--m3-mi-h': `${h}px` }
  if (w != null) vars['--m3-mi-w'] = `${w}px`
  if (rest?.w != null) vars['--m3-mi-rest-w'] = `${rest.w}px`
  if (rest?.h != null) vars['--m3-mi-rest-h'] = `${rest.h}px`
  return vars
}
