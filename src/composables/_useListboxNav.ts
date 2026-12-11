/*
 * Internal (not exported from index.ts): keyboard for a select-only combobox, the field keeping the DOM focus and
 * pointing at the active option with aria-activedescendant (WAI-ARIA APG "Select-Only Combobox"). Same behavior as
 * Compose's ExposedDropdownMenu with a read-only anchor: Enter/Space open the menu, the arrows move the focus
 * between items without changing the value, Enter picks, Escape (Back) closes without a change.
 *
 * Closed: ArrowDown, ArrowUp, Enter, Space and Alt+ArrowDown open it on the selected option, or the first one
 * (Home/End on the first or last one); typing a letter opens it on the first option starting with it.
 * Open: arrows move (no wrap), Home/End, PageUp/PageDown (10 options), typing jumps to the next option starting with
 * what was typed (repeating a letter cycles through the options starting with it); Enter, Space or Alt+ArrowUp pick
 * the active option. Tab closes without a change; Escape is left to the component (its escape stack).
 * Disabled options are skipped. With `editable` (keys from a search box) the text keys stay with the input; with
 * `multiple`, picking toggles an option and the list stays open.
 */
import { computed, ref, watch, type Ref } from 'vue'

export interface ListboxNavOptions {
  /** The options as the list draws them, in order */
  options: () => ReadonlyArray<{ label: string; disabled?: boolean }>
  isOpen: () => boolean
  open: () => void
  close: () => void
  /** Index of the selected option (-1 for none): where the active option starts when the list opens */
  selected: () => number
  /** Picks the option at this index (the component closes the list, or not for a multiple choice) */
  pick: (index: number) => void
  /** The list element, scrolled to keep the active option in view */
  listEl: Ref<HTMLElement | null>
  /** The DOM id of the option at this index */
  optionId: (index: number) => string
  /**
   * Keys come from a text input (a search box): letters, Space, Home and End stay with the input (no typeahead), and
   * nothing is active until an arrow moves it
   */
  editable?: boolean
  /** Several can be picked: picking leaves the list open, and Alt+ArrowUp only closes it */
  multiple?: boolean
}

const PAGE = 10
const TYPEAHEAD_MS = 500

export function useListboxNav(o: ListboxNavOptions) {
  /** Index of the active (visually focused) option, -1 for none */
  const active = ref(-1)
  /** The keyboard moved the active option: it draws its focus ring (a pointer-opened list shows none) */
  const fromKeyboard = ref(false)
  const activeId = computed(() => (o.isOpen() && active.value >= 0 ? o.optionId(active.value) : undefined))

  const enabled = (i: number) => {
    const opt = o.options()[i]
    return !!opt && !opt.disabled
  }
  // The nearest enabled option from `from` in `dir` (from included); -1 when there's none that way
  function step(from: number, dir: 1 | -1) {
    const n = o.options().length
    for (let i = from; i >= 0 && i < n; i += dir) if (enabled(i)) return i
    return -1
  }
  const first = () => step(0, 1)
  const last = () => step(o.options().length - 1, -1)

  // Each time it opens the active option starts on the selected one (or none, until a key moves it)
  watch(o.isOpen, (open) => {
    if (open) active.value = !o.editable && enabled(o.selected()) ? o.selected() : -1
    else fromKeyboard.value = false
  })

  function moveTo(i: number) {
    if (i < 0) return
    active.value = i
    fromKeyboard.value = true
    scrollIntoView(i)
  }

  // Scrolls only the list (scrollIntoView would also scroll the page under a fixed popup)
  function scrollIntoView(i: number) {
    const list = o.listEl.value
    const el = list?.querySelector<HTMLElement>(`#${CSS.escape(o.optionId(i))}`)
    if (!list || !el) return
    const top = el.offsetTop
    const bottom = top + el.offsetHeight
    // A sticky header (a search box) covers the top of the list: the list says how much in its scroll-padding-top
    const pad = parseFloat(getComputedStyle(list).scrollPaddingTop) || 0
    if (top - pad < list.scrollTop) list.scrollTop = top - pad
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
  }

  let typed = ''
  let typedAt = 0
  // The option the typed text points at: searching from the one after the active, or from the active itself while
  // the text grows ("ca" stays on "Canada" after "c" found it); one letter repeated cycles through that letter
  function typeahead(char: string): number {
    const now = performance.now()
    typed = now - typedAt > TYPEAHEAD_MS ? char : typed + char
    typedAt = now
    const opts = o.options()
    const n = opts.length
    if (!n) return -1
    const repeated = typed.length > 1 && [...typed].every((c) => c === typed[0])
    const query = (repeated ? typed[0]! : typed).toLocaleLowerCase()
    const start = typed.length === 1 || repeated ? active.value + 1 : Math.max(active.value, 0)
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n
      if (enabled(i) && opts[i]!.label.trim().toLocaleLowerCase().startsWith(query)) return i
    }
    return -1
  }
  const isChar = (e: KeyboardEvent) => e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' '

  /** Handles a keydown on the field; returns whether it used it */
  function onKeydown(e: KeyboardEvent): boolean {
    if (!o.isOpen()) {
      const openOn = (i: number) => {
        e.preventDefault()
        o.open()
        // The open watcher put it on the selected option; a key that names another one moves it there
        // (with a search box, nothing is active until an arrow moves into the list)
        if (!o.editable) queueMicrotask(() => moveTo(i))
        return true
      }
      switch (e.key) {
        case 'ArrowDown': case 'ArrowUp': case 'Enter': case ' ':
          return openOn(enabled(o.selected()) ? o.selected() : first())
        case 'Home': return openOn(first())
        case 'End': return openOn(last())
      }
      if (isChar(e)) return openOn(typeahead(e.key))
      return false
    }

    const cur = active.value
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        moveTo(cur < 0 ? first() : step(cur + 1, 1) >= 0 ? step(cur + 1, 1) : cur)
        return true
      case 'ArrowUp':
        e.preventDefault()
        if (e.altKey) { if (cur >= 0 && !o.multiple) o.pick(cur); else o.close(); return true }
        moveTo(cur < 0 ? last() : step(cur - 1, -1) >= 0 ? step(cur - 1, -1) : cur)
        return true
      case 'Home': if (o.editable) return false; e.preventDefault(); moveTo(first()); return true
      case 'End': if (o.editable) return false; e.preventDefault(); moveTo(last()); return true
      case 'PageDown': {
        e.preventDefault()
        const target = Math.min(o.options().length - 1, Math.max(cur, 0) + PAGE)
        moveTo(step(target, -1) > cur ? step(target, -1) : step(target, 1))
        return true
      }
      case 'PageUp': {
        e.preventDefault()
        const target = Math.max(0, cur - PAGE)
        moveTo(step(target, 1) < cur || cur < 0 ? step(target, 1) : step(target, -1))
        return true
      }
      case 'Enter':
        e.preventDefault()
        if (cur >= 0) o.pick(cur); else o.close()
        return true
      case ' ':
        if (o.editable) return false
        e.preventDefault()
        // A space inside a typed word ("new y…") is part of it
        if (typed && performance.now() - typedAt <= TYPEAHEAD_MS) { const i = typeahead(' '); if (i >= 0) moveTo(i); return true }
        if (cur >= 0) o.pick(cur); else o.close()
        return true
      case 'Tab':
        o.close()
        return false
    }
    if (isChar(e) && !o.editable) {
      e.preventDefault()
      const i = typeahead(e.key)
      if (i >= 0) moveTo(i)
      return true
    }
    return false
  }

  return {
    active,
    activeId,
    fromKeyboard,
    onKeydown,
    setActive: (i: number) => { active.value = i; fromKeyboard.value = false },
    /** Makes the option at this index active from the keyboard (its focus ring) and scrolls it into view: keys a component handles itself (MTreeSelect's Left/Right) */
    moveTo,
  }
}
