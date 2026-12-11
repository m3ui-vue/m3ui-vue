import { describe, it, expect, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { h, nextTick } from 'vue'
import MCascader from '../components/MCascader.vue'
import MForm from '../components/MForm.vue'
import type { CascaderOption } from '../components/MCascader.vue'

afterEach(() => { document.body.innerHTML = '' })

// Argentina ─┬ CABA ─┬ Palermo
//            │       └ Recoleta
//            ├ Córdoba ─ Capital
//            └ Mendoza (disabled) ─ Godoy Cruz
// Uruguay ── Montevideo
// Chile (leaf)
const options: CascaderOption[] = [
  {
    value: 'ar', label: 'Argentina', children: [
      { value: 'caba', label: 'CABA', children: [{ value: 'palermo', label: 'Palermo' }, { value: 'recoleta', label: 'Recoleta' }] },
      { value: 'cba', label: 'Córdoba', children: [{ value: 'capital', label: 'Capital' }] },
      { value: 'mza', label: 'Mendoza', disabled: true, children: [{ value: 'godoy', label: 'Godoy Cruz' }] },
    ],
  },
  { value: 'uy', label: 'Uruguay', children: [{ value: 'mvd', label: 'Montevideo' }] },
  { value: 'cl', label: 'Chile' },
]

const tick = async () => { await nextTick(); await nextTick() }

function setup(props: Record<string, unknown> = {}) {
  const w = mount(MCascader, { props: { label: 'Place', options, modelValue: null, ...props }, attachTo: document.body })
  const field = () => w.find('[aria-haspopup="listbox"]').element as HTMLElement
  const key = async (el: Element, k: string, init: KeyboardEventInit = {}) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))
    await tick()
  }
  const clean = (t: string | null | undefined) => (t ?? '').replace(/chevron_right|check/g, '').trim()
  /** The listboxes on screen: the columns, or the level on screen one at a time */
  const columns = () => [...document.body.querySelectorAll<HTMLElement>('[role="listbox"]')]
    .filter((l) => l.closest<HTMLElement>('[data-menu-level]')?.style.position !== 'absolute')
  const labels = (col: number) => [...columns()[col]!.querySelectorAll('[role="option"]')].map((o) => clean(o.textContent))
  const option = (label: string) => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => clean(o.textContent) === label)!
  const activeLabel = (el: Element = field()) => {
    const id = el.getAttribute('aria-activedescendant')
    return id ? clean(document.getElementById(id)?.textContent) : undefined
  }
  const emitted = () => w.emitted('update:modelValue')?.map((e) => e[0])
  const openIt = async () => { field().click(); await tick() }
  const click = async (label: string) => { option(label).click(); await tick() }
  return { w, field, key, columns, labels, option, activeLabel, emitted, openIt, click }
}

describe('MCascader columns', () => {
  it('is a combobox over one listbox per level; a branch opens the next column, a leaf picks its path', async () => {
    const s = setup()
    expect(s.field().getAttribute('role')).toBe('combobox')
    expect(s.field().getAttribute('aria-expanded')).toBe('false')
    await s.openIt()
    expect(s.field().getAttribute('aria-expanded')).toBe('true')
    expect(s.columns()).toHaveLength(1)
    expect(s.labels(0)).toEqual(['Argentina', 'Uruguay', 'Chile'])
    expect(s.columns()[0]!.getAttribute('aria-label')).toBe('Place')
    await s.click('Argentina')
    expect(s.columns()).toHaveLength(2)
    expect(s.labels(1)).toEqual(['CABA', 'Córdoba', 'Mendoza'])
    expect(s.columns()[1]!.getAttribute('aria-label')).toBe('Argentina')
    expect(s.option('Argentina').getAttribute('aria-selected')).toBe('true')
    expect(s.emitted()).toBeUndefined()
    await s.click('CABA')
    expect(s.labels(2)).toEqual(['Palermo', 'Recoleta'])
    // Another branch in an earlier column swaps the deeper columns
    await s.click('Córdoba')
    expect(s.columns()).toHaveLength(3)
    expect(s.labels(2)).toEqual(['Capital'])
    await s.click('CABA')
    await s.click('Palermo')
    expect(s.emitted()).toEqual([['ar', 'caba', 'palermo']])
    expect(s.w.emitted('change')?.[0]?.[1]).toEqual([options[0], options[0]!.children![0], options[0]!.children![0]!.children![0]])
    expect(s.field().getAttribute('aria-expanded')).toBe('false')
  })

  it('shows the path of labels with the separator, or the last label; opens on the selected path', async () => {
    const s = setup({ modelValue: ['ar', 'caba', 'recoleta'] })
    expect(s.field().textContent).toContain('Argentina / CABA / Recoleta')
    await s.w.setProps({ separator: ' > ' })
    expect(s.field().textContent).toContain('Argentina > CABA > Recoleta')
    await s.w.setProps({ showAllLevels: false })
    expect(s.field().textContent!.trim()).toBe('Recoleta')
    await s.openIt()
    expect(s.columns()).toHaveLength(3)
    expect(s.option('Recoleta').textContent).toContain('check')
    expect(s.option('CABA').getAttribute('aria-selected')).toBe('true')
  })

  it('a disabled option neither picks nor opens', async () => {
    const s = setup()
    await s.openIt()
    await s.click('Argentina')
    await s.click('Mendoza')
    expect(s.columns()).toHaveLength(2)
    expect(s.option('Mendoza').getAttribute('aria-disabled')).toBe('true')
    expect(s.emitted()).toBeUndefined()
  })

  it('clearable empties it', async () => {
    const s = setup({ modelValue: ['cl'], clearable: true })
    ;(s.w.find('[aria-label="Clear"]').element as HTMLElement).click()
    expect(s.emitted()).toEqual([null])
  })
})

describe('MCascader emitPath / changeOnSelect', () => {
  it('emit-path="false" emits the last value and reads one', async () => {
    const s = setup({ emitPath: false, modelValue: 'capital' })
    expect(s.field().textContent).toContain('Argentina / Córdoba / Capital')
    await s.openIt()
    expect(s.columns()).toHaveLength(3)
    await s.click('Uruguay')
    await s.click('Montevideo')
    expect(s.emitted()).toEqual(['mvd'])
  })

  it('changeOnSelect picks a branch and keeps the list open on its column', async () => {
    const s = setup({ changeOnSelect: true })
    await s.openIt()
    await s.click('Argentina')
    expect(s.emitted()).toEqual([['ar']])
    expect(s.columns()).toHaveLength(2)
    expect(s.field().getAttribute('aria-expanded')).toBe('true')
    await s.click('CABA')
    expect(s.emitted()).toEqual([['ar'], ['ar', 'caba']])
    await s.click('Palermo')
    expect(s.field().getAttribute('aria-expanded')).toBe('false')
  })

  it('changeOnSelect with emit-path="false" emits the branch value', async () => {
    const s = setup({ changeOnSelect: true, emitPath: false })
    await s.openIt()
    await s.click('Uruguay')
    expect(s.emitted()).toEqual(['uy'])
  })
})

describe('MCascader expandTrigger', () => {
  const enter = async (el: HTMLElement, pointerType = 'mouse') => {
    el.dispatchEvent(new PointerEvent('pointerenter', { pointerType }))
    await tick()
  }

  it('hover opens a branch with the mouse, closes it on a leaf; never with touch', async () => {
    const s = setup({ expandTrigger: 'hover' })
    await s.openIt()
    await enter(s.option('Argentina'))
    expect(s.columns()).toHaveLength(2)
    await enter(s.option('CABA'))
    expect(s.columns()).toHaveLength(3)
    await enter(s.option('Chile'))
    expect(s.columns()).toHaveLength(1)
    await enter(s.option('Uruguay'), 'touch')
    expect(s.columns()).toHaveLength(1)
    expect(s.emitted()).toBeUndefined()
  })

  it('click (default) ignores hovering', async () => {
    const s = setup()
    await s.openIt()
    await enter(s.option('Argentina'))
    expect(s.columns()).toHaveLength(1)
  })
})

describe('MCascader multiple', () => {
  const checkOf = (el: HTMLElement) => el.getAttribute('aria-checked')
  const checkbox = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-cascader-check]')!

  it('tri-state parents from the checked leaves', async () => {
    const s = setup({ multiple: true, modelValue: [['ar', 'caba', 'palermo']] })
    await s.openIt()
    expect(s.columns()).toHaveLength(3)
    expect(checkOf(s.option('Argentina'))).toBe('mixed')
    expect(checkOf(s.option('CABA'))).toBe('mixed')
    expect(checkOf(s.option('Palermo'))).toBe('true')
    expect(checkOf(s.option('Recoleta'))).toBe('false')
    expect(s.columns()[0]!.getAttribute('aria-multiselectable')).toBe('true')
  })

  it("checking a branch checks its enabled leaves (checkStrategy 'child'); a row click opens it", async () => {
    const s = setup({ multiple: true, modelValue: [] })
    await s.openIt()
    await s.click('Argentina')
    expect(s.emitted()).toBeUndefined()
    expect(s.columns()).toHaveLength(2)
    checkbox(s.option('Argentina')).click()
    await tick()
    // Mendoza is disabled: its Godoy Cruz stays out
    expect(s.emitted()?.[0]).toEqual([['ar', 'caba', 'palermo'], ['ar', 'caba', 'recoleta'], ['ar', 'cba', 'capital']])
    expect(s.field().getAttribute('aria-expanded')).toBe('true')
  })

  it("checkStrategy 'parent' and 'all'", async () => {
    const s = setup({ multiple: true, modelValue: [], checkStrategy: 'parent' })
    await s.openIt()
    await s.click('Argentina')
    checkbox(s.option('CABA')).click()
    await tick()
    expect(s.emitted()?.[0]).toEqual([['ar', 'caba']])
    await s.w.setProps({ checkStrategy: 'all', modelValue: [['uy']] })
    await s.click('Uruguay')
    checkbox(s.option('Montevideo')).click()
    await tick()
    // Unchecking the only leaf leaves nothing
    expect(s.emitted()?.[1]).toEqual([])
  })

  it('emit-path="false" with multiple holds values', async () => {
    const s = setup({ multiple: true, emitPath: false, modelValue: ['caba'] })
    await s.openIt()
    expect(checkOf(s.option('Argentina'))).toBe('mixed')
    await s.click('Chile')
    expect(s.emitted()?.[0]).toEqual(['palermo', 'recoleta', 'cl'])
  })

  it('chips with +N show the paths, and removing a branch chip unchecks it all', async () => {
    const s = setup({ multiple: true, maxChips: 1, checkStrategy: 'parent', modelValue: [['ar', 'caba'], ['uy']] })
    expect(s.field().textContent).toContain('Argentina / CABA')
    expect(s.field().textContent).toContain('+1')
    ;(s.w.find('[aria-label="Remove Argentina / CABA"]').element as HTMLElement).click()
    expect(s.emitted()?.[0]).toEqual([['uy']])
  })

  it('Space checks the active option, Enter opens a branch', async () => {
    const s = setup({ multiple: true, modelValue: [] })
    await s.key(s.field(), 'ArrowDown')
    expect(s.activeLabel()).toBe('Argentina')
    await s.key(s.field(), 'Enter')
    expect(s.activeLabel()).toBe('CABA')
    await s.key(s.field(), ' ')
    expect(s.emitted()?.[0]).toEqual([['ar', 'caba', 'palermo'], ['ar', 'caba', 'recoleta']])
    expect(s.field().getAttribute('aria-expanded')).toBe('true')
  })
})

describe('MCascader search', () => {
  it('lists the matching full paths with the match marked; picking one sets the path', async () => {
    const s = setup({ searchable: true })
    await s.openIt()
    const input = document.body.querySelector<HTMLInputElement>('input[type="text"]')!
    expect(document.activeElement).toBe(input)
    input.value = 'ca'
    input.dispatchEvent(new Event('input'))
    await tick()
    const rows = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]
    // Leaves only, a path matching through any of its labels
    expect(rows.map((r) => r.textContent!.trim())).toEqual(['Argentina / CABA / Palermo', 'Argentina / CABA / Recoleta', 'Argentina / Córdoba / Capital'])
    expect([...rows[0]!.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['CA'])
    expect([...rows[2]!.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['Ca'])
    await s.key(input, 'ArrowDown')
    await s.key(input, 'ArrowDown')
    expect(s.activeLabel(input)).toBe('Argentina / CABA / Recoleta')
    await s.key(input, 'Enter')
    expect(s.emitted()).toEqual([['ar', 'caba', 'recoleta']])
  })

  it('a disabled path is listed but not picked; no match shows the empty text', async () => {
    const s = setup({ searchable: true })
    await s.openIt()
    const input = document.body.querySelector<HTMLInputElement>('input[type="text"]')!
    input.value = 'godoy'
    input.dispatchEvent(new Event('input'))
    await tick()
    const row = document.body.querySelector<HTMLElement>('[role="option"]')!
    expect(row.getAttribute('aria-disabled')).toBe('true')
    row.click()
    await tick()
    expect(s.emitted()).toBeUndefined()
    input.value = 'zzz'
    input.dispatchEvent(new Event('input'))
    await tick()
    expect(document.body.textContent).toContain('No results')
  })

  it('with changeOnSelect, branches are results too', async () => {
    const s = setup({ searchable: true, changeOnSelect: true })
    await s.openIt()
    const input = document.body.querySelector<HTMLInputElement>('input[type="text"]')!
    input.value = 'urug'
    input.dispatchEvent(new Event('input'))
    await tick()
    const rows = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].map((r) => r.textContent!.trim())
    expect(rows).toEqual(['Uruguay', 'Uruguay / Montevideo'])
  })
})

describe('MCascader keyboard', () => {
  it('Up/Down in a column, Right into the next, Left back, Enter picks a leaf', async () => {
    const s = setup()
    await s.key(s.field(), 'ArrowDown')
    expect(s.field().getAttribute('aria-expanded')).toBe('true')
    expect(s.activeLabel()).toBe('Argentina')
    // The active option's children show in the next column
    expect(s.columns()).toHaveLength(2)
    await s.key(s.field(), 'ArrowDown')
    expect(s.activeLabel()).toBe('Uruguay')
    expect(s.labels(1)).toEqual(['Montevideo'])
    await s.key(s.field(), 'ArrowUp')
    await s.key(s.field(), 'ArrowRight')
    expect(s.activeLabel()).toBe('CABA')
    expect(s.columns()).toHaveLength(3)
    await s.key(s.field(), 'ArrowRight')
    expect(s.activeLabel()).toBe('Palermo')
    await s.key(s.field(), 'ArrowLeft')
    expect(s.activeLabel()).toBe('CABA')
    expect(s.columns()).toHaveLength(3)
    await s.key(s.field(), 'ArrowLeft')
    expect(s.activeLabel()).toBe('Argentina')
    expect(s.columns()).toHaveLength(2)
    await s.key(s.field(), 'Enter')
    expect(s.activeLabel()).toBe('CABA')
    await s.key(s.field(), 'End')
    // Mendoza is disabled: skipped
    expect(s.activeLabel()).toBe('Córdoba')
    await s.key(s.field(), 'Enter')
    await s.key(s.field(), 'Enter')
    expect(s.emitted()).toEqual([['ar', 'cba', 'capital']])
    expect(s.field().getAttribute('aria-expanded')).toBe('false')
  })

  it('Home/End, typeahead, Escape closes', async () => {
    const s = setup()
    await s.key(s.field(), 'ArrowDown')
    await s.key(s.field(), 'End')
    expect(s.activeLabel()).toBe('Chile')
    await s.key(s.field(), 'Home')
    expect(s.activeLabel()).toBe('Argentina')
    await s.key(s.field(), 'u')
    expect(s.activeLabel()).toBe('Uruguay')
    await s.key(s.field(), 'Escape')
    expect(s.field().getAttribute('aria-expanded')).toBe('false')
    expect(s.emitted()).toBeUndefined()
  })

  it('opens on the selected option, in its column', async () => {
    const s = setup({ modelValue: ['ar', 'caba', 'recoleta'] })
    await s.key(s.field(), 'ArrowDown')
    expect(s.activeLabel()).toBe('Recoleta')
    await s.key(s.field(), 'ArrowUp')
    expect(s.activeLabel()).toBe('Palermo')
  })

  it('mirrors the columns and Left/Right right to left', async () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      const s = setup()
      await s.key(s.field(), 'ArrowDown')
      await s.key(s.field(), 'ArrowLeft')
      expect(s.activeLabel()).toBe('CABA')
      await s.key(s.field(), 'ArrowRight')
      expect(s.activeLabel()).toBe('Argentina')
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })
})

describe('MCascader lazy options', () => {
  it('loads a column on open with a spinner, then shows it; once', async () => {
    let resolve!: (v: CascaderOption[]) => void
    const calls: unknown[] = []
    const loadOptions = (o: CascaderOption) => { calls.push(o.value); return new Promise<CascaderOption[]>((r) => { resolve = r }) }
    const s = setup({ options: [{ value: 'root', label: 'Root' }, { value: 'leaf', label: 'Leaf', leaf: true }], loadOptions })
    await s.openIt()
    expect(s.option('Root').textContent).toContain('chevron_right')
    expect(s.option('Leaf').textContent).not.toContain('chevron_right')
    await s.click('Root')
    expect(calls).toEqual(['root'])
    expect(s.option('Root').getAttribute('aria-busy')).toBe('true')
    expect(s.option('Root').querySelector('[role="progressbar"]')).not.toBeNull()
    resolve([{ value: 'kid', label: 'Kid' }])
    await flushPromises()
    await tick()
    expect(s.columns()).toHaveLength(2)
    expect(s.labels(1)).toEqual(['Kid'])
    expect(s.option('Root').hasAttribute('aria-busy')).toBe(false)
    expect(s.w.emitted('load')?.[0]?.[1]).toEqual([{ value: 'kid', label: 'Kid' }])
    await s.click('Leaf')
    expect(s.emitted()).toEqual([['leaf']])
    await s.openIt()
    await s.click('Root')
    expect(calls).toEqual(['root'])
  })

  it('Right loads, then moves into the loaded column; no children makes it a leaf', async () => {
    const s = setup({ options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], loadOptions: async (o: CascaderOption) => (o.value === 'a' ? [{ value: 'a1', label: 'A1' }] : []) })
    await s.key(s.field(), 'ArrowDown')
    await s.key(s.field(), 'ArrowRight')
    await flushPromises()
    await tick()
    expect(s.activeLabel()).toBe('A1')
    await s.key(s.field(), 'ArrowLeft')
    await s.key(s.field(), 'ArrowDown')
    await s.key(s.field(), 'ArrowRight')
    await flushPromises()
    await tick()
    expect(s.activeLabel()).toBe('B')
    expect(s.option('B').textContent).not.toContain('chevron_right')
  })
})

describe('MCascader one level at a time', () => {
  const finish = () => document.body.querySelectorAll('[data-menu-level]').forEach((el) => (el as HTMLElement).getAnimations?.().forEach((a) => a.finish()))
  const level = (n: number) => document.body.querySelector<HTMLElement>(`[data-menu-level="${n}"]`)

  it('modal: a level at a time with a back row, the same keyboard', async () => {
    const s = setup({ mode: 'modal' })
    await s.key(s.field(), 'Enter')
    const box = document.body.querySelector<HTMLElement>('[role="dialog"] [role="group"]')!
    expect(box).not.toBeNull()
    expect(document.activeElement).toBe(box)
    expect(level(0)!.textContent).toContain('Argentina')
    await s.click('Argentina')
    finish()
    await tick()
    expect(level(1)).not.toBeNull()
    expect(level(1)!.querySelector('button')!.textContent).toContain('Argentina')
    expect([...level(1)!.querySelectorAll('[role="option"]')].map((o) => o.textContent!.replace(/chevron_right/g, '').trim())).toEqual(['CABA', 'Córdoba', 'Mendoza'])
    // Back row
    level(1)!.querySelector('button')!.click()
    await tick()
    finish()
    await tick()
    expect(level(1)).toBeNull()
    expect(level(0)!.textContent).toContain('Uruguay')
    // Keyboard (from Argentina, the option it came back to): Right goes in, Left back, Enter picks
    await s.key(box, 'ArrowDown')
    expect(s.activeLabel(box)).toBe('Uruguay')
    await s.key(box, 'ArrowUp')
    expect(s.activeLabel(box)).toBe('Argentina')
    await s.key(box, 'ArrowRight')
    finish()
    expect(s.activeLabel(box)).toBe('CABA')
    await s.key(box, 'ArrowRight')
    finish()
    expect(s.activeLabel(box)).toBe('Palermo')
    expect(level(2)!.querySelector('button')!.textContent).toContain('CABA')
    await s.key(box, 'Enter')
    expect(s.emitted()).toEqual([['ar', 'caba', 'palermo']])
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('modal opens on the selected option\'s level', async () => {
    const s = setup({ mode: 'modal', modelValue: ['uy', 'mvd'] })
    await s.openIt()
    expect(level(1)).not.toBeNull()
    expect(level(1)!.textContent).toContain('Montevideo')
    expect(level(1)!.querySelector('button')!.textContent).toContain('Uruguay')
  })

  it('levels="single" docked, and Left goes back', async () => {
    const s = setup({ levels: 'single' })
    await s.key(s.field(), 'ArrowDown')
    await s.key(s.field(), 'ArrowRight')
    finish()
    await tick()
    expect(level(1)).not.toBeNull()
    expect(s.activeLabel()).toBe('CABA')
    await s.key(s.field(), 'ArrowLeft')
    finish()
    await tick()
    expect(level(1)).toBeNull()
    expect(s.activeLabel()).toBe('Argentina')
  })

  it("levels='auto' goes one at a time in a compact window", async () => {
    const before = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 })
    try {
      const s = setup()
      await s.openIt()
      await s.click('Argentina')
      finish()
      await tick()
      expect(level(1)).not.toBeNull()
      expect(document.body.querySelectorAll('[role="listbox"]').length).toBe(1)
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: before })
    }
  })
})

describe('MCascader in a form', () => {
  it('required validates through MForm', async () => {
    const w = mount(MForm, {
      slots: { default: () => h(MCascader, { label: 'Place', options, modelValue: null, name: 'place', required: true }) },
      attachTo: document.body,
    })
    await nextTick()
    expect(await (w.vm as any).validate()).toBe(false)
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(true)
    expect(w.find('[aria-haspopup="listbox"]').attributes('aria-invalid')).toBe('true')
  })

  it('rules see the path', async () => {
    const w = mount(MCascader, {
      props: { label: 'Place', options, modelValue: ['ar'], rules: [(v: unknown) => (v as unknown[]).length === 3 || 'Pick a city'] },
      attachTo: document.body,
    })
    expect(await (w.vm as any).validate()).toBe(false)
    await nextTick()
    expect(w.find('[role="alert"]').text()).toBe('Pick a city')
  })

  it('consumer class/data-* land on the field once, other attrs on the trigger', async () => {
    const w = mount(MCascader, {
      props: { options, modelValue: null },
      attrs: { class: 'consumer-class', 'data-consumer': 'yes', 'aria-label': 'Pick a place' },
      attachTo: document.body,
    })
    await nextTick()
    const matches = document.body.querySelectorAll('[data-consumer="yes"]')
    expect(matches).toHaveLength(1)
    expect(matches[0]!.classList.contains('consumer-class')).toBe(true)
    expect(w.find('[aria-haspopup="listbox"]').attributes('aria-label')).toBe('Pick a place')
  })

  it('every field variant renders', async () => {
    for (const p of [{ variant: 'outlined' }, { variant: 'filled', tonal: true }, { labelPosition: 'above' }, { leadingIcon: 'place', hint: 'Hint' }, { error: 'Bad' }]) {
      const w = mount(MCascader, { props: { label: 'Place', options, modelValue: ['cl'], ...p }, attachTo: document.body })
      expect(w.text()).toContain('Chile')
      w.unmount()
    }
  })
})
