import { getCurrentInstance, onMounted, watch, warn as vueWarn } from 'vue'

/**
 * Development-only checks: misuses that don't throw but leave an app broken or inaccessible (a stylesheet not
 * imported, an icon button nobody can name, a palette that doesn't exist). Each message is printed once.
 *
 * `DEV` is `process.env.NODE_ENV !== 'production'` as the app's bundler sees it: Vite's library mode leaves
 * `process.env` alone, so Vite, webpack or Rollup in the app replace it, and in a production build no check runs.
 * Where nothing defines `process` (an unbundled page) there are no checks. Apps can also turn
 * them off with `createM3UI({ devChecks: false })`.
 */
// The library doesn't depend on Node's types: what the app's bundler replaces, declared for this module only
declare const process: { env: { NODE_ENV?: string } }

// Read inside a try and never guarded by `typeof process`: bundlers replace the exact `process.env.NODE_ENV` text but
// leave `typeof process` alone, which in a browser is 'undefined' and would turn the checks off in every app
function nodeEnv(): string | undefined {
  try {
    return process.env.NODE_ENV
  } catch {
    return undefined
  }
}
const env = nodeEnv()

export const DEV: boolean = env !== undefined && env !== 'production'

/** Under a test runner (Vitest, Jest): the DOM has no stylesheets, and one page loads many apps */
export const UNDER_TEST: boolean = env === 'test'

let enabled = true
const warned = new Set<string>()

/** @internal createM3UI({ devChecks }) */
export function __setDevChecks(on: boolean) {
  enabled = on
}

/** @internal Tests */
export function __resetDevWarnings() {
  warned.clear()
  enabled = true
}

/**
 * Warns once per `key` (by default `where` + `message`; `null` for a caller that keeps its own once-only flag).
 * Inside a component it goes through Vue's own warn, which adds the component trace that says which instance it was.
 */
export function devWarn(where: string, message: string, key: string | null = `${where}: ${message}`) {
  if (!DEV || !enabled) return
  if (key !== null) {
    if (warned.has(key)) return
    warned.add(key)
  }
  const text = `[m3ui] ${where}: ${message}`
  if (getCurrentInstance()) vueWarn(text)
  else console.warn(text)
}

/** Whether a control has an accessible name besides its visible label: aria-label or aria-labelledby */
function namedByAria(attrs: Record<string, unknown>): boolean {
  return !!(attrs['aria-label'] || attrs['aria-labelledby'] || attrs.ariaLabel || attrs.ariaLabelledby)
}

/**
 * A control that screen readers can't name: no `label` (or its own visible text) and no aria-label/aria-labelledby.
 * `hint` names the prop to pass.
 */
export function checkAccessibleName(where: string, named: unknown, attrs: Record<string, unknown>, hint = 'label') {
  if (!DEV || named || namedByAria(attrs)) return
  devWarn(where, `has no accessible name, so screen readers announce it as an unnamed control. Pass \`${hint}\` (or aria-label)`)
}

/** For a field's setup: warns once it's mounted if it has no `label` and no aria-label/aria-labelledby */
export function checkFieldName(label: () => unknown) {
  if (!DEV) return
  const instance = getCurrentInstance()
  if (!instance) return
  const type = instance.type as { __name?: string; name?: string }
  onMounted(() => checkAccessibleName(type.__name ?? type.name ?? 'Field', label(), instance.attrs))
}

/** Items whose `key` repeats: the component tells them apart by it (selection, v-model, drag and drop) */
export function checkUnique<T>(where: string, items: readonly T[] | undefined, key: (item: T) => unknown, what = 'value') {
  if (!DEV || !Array.isArray(items) || items.length < 2) return
  const seen = new Set<unknown>()
  for (const item of items) {
    const k = item == null ? undefined : key(item)
    if (k === undefined) continue
    if (seen.has(k)) {
      devWarn(where, `two items share the ${what} ${JSON.stringify(k)}: selecting, moving or removing one also hits the other. Give each its own ${what}`)
      return
    }
    seen.add(k)
  }
}

/** For a component's setup: checks the list now and whenever it changes */
export function watchUnique<T>(where: string, items: () => readonly T[] | undefined, key: (item: T) => unknown, what = 'value') {
  if (!DEV) return
  watch(items, (list) => checkUnique(where, list, key, what), { immediate: true })
}
