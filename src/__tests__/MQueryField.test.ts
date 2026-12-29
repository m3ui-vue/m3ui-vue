import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MQueryField from '../components/MQueryField.vue'
import type { SearchQuery, SearchQueryField } from '../composables/searchQuery'

const FIELDS: SearchQueryField[] = [
  { key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }] },
  { key: 'author', label: 'Author', options: ['ana', 'Bo Díaz'], type: 'text' },
  { key: 'created', type: 'date' },
  { key: 'draft', type: 'boolean', negatable: false },
]

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function setup(props: Record<string, unknown> = {}, initial = '', slots = {}) {
  const text = ref(initial)
  const query = ref<SearchQuery>()
  const recent = ref(props.recent as string[] | undefined)
  const extra = ref<Record<string, unknown>>({})
  const onSearch = vi.fn()
  const onQuery = vi.fn((q: SearchQuery) => { query.value = q })
  const renders = { n: 0 }
  const Host = defineComponent({
    setup: () => () => {
      renders.n++
      return h(MQueryField, {
        // A new array each render, as an inline literal gives
        fields: [...FIELDS], ...props, ...extra.value,
        modelValue: text.value, 'onUpdate:modelValue': (v: string) => (text.value = v),
        query: query.value, 'onUpdate:query': onQuery,
        ...(recent.value ? { recent: recent.value, 'onUpdate:recent': (v: string[]) => (recent.value = v) } : {}),
        onSearch,
      }, slots)
    },
  })
  wrapper = mount(Host, { attachTo: document.body })
  const el = wrapper.find('input[role=combobox]').element as HTMLInputElement
  const settle = async () => { for (let i = 0; i < 4; i++) await nextTick() }
  const type = async (value: string, caret = value.length) => {
    el.focus()
    el.value = value
    el.setSelectionRange(caret, caret)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
  }
  const key = async (k: string, opts: KeyboardEventInit = {}, target: HTMLElement = el) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts })
    target.dispatchEvent(e)
    await settle()
    return e
  }
  return { text, query, recent, extra, onSearch, onQuery, renders, el, type, key, settle }
}
const options = () => [...document.body.querySelectorAll<HTMLElement>('[role=option]')]
const labels = () => options().map((o) => o.querySelector('.truncate')!.textContent)

describe('MQueryField', () => {
  it('lists the fields on focus and completes a name, a value and the space after it', async () => {
    const { el, type, key, text, settle } = setup()
    expect(el.getAttribute('aria-expanded')).toBe('false')
    el.focus()
    await settle()
    expect(labels()).toEqual(['Status', 'Author', 'created', 'draft'])
    expect(el.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(el.getAttribute('aria-controls')!)?.getAttribute('role')).toBe('listbox')

    await type('sta')
    expect(labels()).toEqual(['Status'])
    // Nothing is chosen until an arrow asks: Enter would search
    expect(el.getAttribute('aria-activedescendant')).toBeNull()
    await key('ArrowDown')
    expect(document.getElementById(el.getAttribute('aria-activedescendant')!)?.getAttribute('aria-selected')).toBe('true')
    await key('Enter')
    expect(text.value).toBe('status:')
    expect(labels()).toEqual(['Open', 'Closed'])
    await key('ArrowDown')
    await key('ArrowDown')
    await key('Tab')
    expect(text.value).toBe('status:closed ')
    expect(options()).toHaveLength(0)
  })

  it('completes in the middle of the text and quotes what needs it', async () => {
    const { type, text, el } = setup()
    await type('author:bo rest', 9)
    expect(labels()).toEqual(['Bo Díaz'])
    options()[0]!.click()
    await nextTick()
    expect(text.value).toBe('author:"Bo Díaz" rest')
    expect(el.selectionStart).toBe(17)
  })

  it('leaves out the values already in the filter, and fields that can not be excluded', async () => {
    const { type } = setup()
    await type('status:open,')
    expect(labels()).toEqual(['Closed'])
    await type('-')
    expect(labels()).not.toContain('draft')
  })

  it('offers operators and dates for a date', async () => {
    const { type, key, text } = setup()
    await type('created:')
    expect(labels()).toEqual(['Today', 'Yesterday', 'Last 7 days', 'Last 30 days', 'is after', 'is on or after', 'is before', 'is on or before', 'between'])
    options()[2]!.click()
    await nextTick()
    expect(text.value).toBe('created:>=-7d ')
    await type('created:')
    options()[4]!.click()
    await nextTick(); await nextTick()
    expect(text.value).toBe('created:>')
    expect(labels()).toEqual(['Today', 'Yesterday'])
    await key('Escape')
  })

  it('offers a whole filter for a free word, unless told not to', async () => {
    const { type, text, extra } = setup()
    await type('foo clo')
    expect(labels()).toEqual(['Closed'])
    options()[0]!.click()
    await nextTick()
    expect(text.value).toBe('foo status:closed ')
    extra.value = { suggestValues: false }
    await type('clo')
    expect(options()).toHaveLength(0)
  })

  it('searches on Enter with what it means', async () => {
    const { type, key, onSearch } = setup()
    await type('status:open crash')
    await key('Enter')
    expect(onSearch).toHaveBeenCalledTimes(1)
    expect(onSearch.mock.calls[0]![0]).toBe('status:open crash')
    expect(onSearch.mock.calls[0]![1]).toMatchObject({ valid: true, filters: [{ field: 'status' }], terms: [{ text: 'crash' }] })
  })

  it('emits the query on mount and when it changes, and does not loop on an inline fields array', async () => {
    const { onQuery, renders, type, settle } = setup({}, 'status:open')
    await settle()
    expect(onQuery).toHaveBeenCalledTimes(1)
    expect(onQuery.mock.calls[0]![0].filters).toHaveLength(1)
    expect(renders.n).toBeLessThan(5)
    await type('status:closed')
    expect(onQuery).toHaveBeenCalledTimes(2)
  })

  it('marks problems once the caret leaves them, and says them', async () => {
    const { type, el, settle } = setup()
    await type('nope:x')
    expect(el.getAttribute('aria-invalid')).toBeNull()
    await type('nope:x ')
    expect(el.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(el.getAttribute('aria-describedby')!)!.textContent).toBe('There is no filter called “nope”')
    expect(wrapper!.find('.m3-query-token-bad').text()).toBe('nope:x')
    await type('status:opne')
    el.blur()
    await settle()
    expect(document.getElementById(el.getAttribute('aria-describedby')!)!.textContent).toContain('opne')
  })

  it('draws exactly the text of the input under it', async () => {
    const { type } = setup()
    for (const s of ['a  status:open,closed  -author:"Bo Díaz" "x y" created:2026..2027 ', 'status:', '😀 -draft:true,']) {
      await type(s)
      expect(wrapper!.find('.m3-query-mirror').element.textContent).toBe(s)
    }
  })

  it('looks values up as they are typed, aborting replaced lookups', async () => {
    vi.useFakeTimers()
    const signals: AbortSignal[] = []
    const loadOptions = vi.fn(async (q: string, signal: AbortSignal) => {
      signals.push(signal)
      await new Promise((r) => setTimeout(r, 100))
      return [`${q}-1`]
    })
    const { type } = setup({ fields: [{ key: 'repo', loadOptions }] })
    await type('repo:a')
    expect(document.body.querySelector('[role=status]')).not.toBeNull()
    await vi.advanceTimersByTimeAsync(250)
    await type('repo:ab')
    await vi.advanceTimersByTimeAsync(400)
    expect(loadOptions.mock.calls.map((c) => c[0])).toEqual(['a', 'ab'])
    expect(signals[0]!.aborted).toBe(true)
    expect(labels()).toEqual(['ab-1'])
    expect(document.body.querySelector('[role=status]')).toBeNull()
  })

  it('keeps recent searches and lists saved ones', async () => {
    const { el, type, key, recent, text, onSearch, settle } = setup({ recent: ['old'], maxRecent: 2, saved: [{ label: 'Mine', query: 'author:ana' }] })
    await type('a')
    await key('Enter')
    await type('b')
    await key('Enter')
    expect(recent.value).toEqual(['b', 'a'])
    await type('')
    expect(labels().slice(0, 3)).toEqual(['b', 'a', 'Mine'])
    options()[2]!.click()
    await settle()
    expect(text.value).toBe('author:ana')
    expect(onSearch).toHaveBeenLastCalledWith('author:ana', expect.anything())
    await type('')
    const btn = [...document.body.querySelectorAll('button')].find((b) => b.textContent!.includes('Clear recent'))!
    btn.click()
    await settle()
    expect(recent.value).toEqual([])
    expect(document.activeElement).toBe(el)
  })

  it('Escape closes the list, then empties the field, then leaves it', async () => {
    const { type, key, text, el } = setup()
    await type('sta')
    await key('Escape')
    expect(options()).toHaveLength(0)
    expect(text.value).toBe('sta')
    const e = await key('Escape')
    expect(e.defaultPrevented).toBe(true)
    expect(text.value).toBe('')
    await key('Escape')
    expect(document.activeElement).not.toBe(el)
  })

  it('does nothing with keys that belong to an IME', async () => {
    const { type, key, onSearch } = setup()
    await type('sta')
    await key('Enter', { isComposing: true })
    expect(onSearch).not.toHaveBeenCalled()
    expect(options()).toHaveLength(1)
  })

  it('suggests nothing read-only, disabled or with suggest off', async () => {
    for (const p of [{ readonly: true }, { disabled: true }, { suggest: false }]) {
      const { el, key } = setup(p, 'status:open')
      el.focus()
      await key('ArrowDown')
      expect(options()).toHaveLength(0)
      if (!('suggest' in p)) expect(wrapper!.find('[aria-label="Clear search"]').exists()).toBe(false)
      wrapper!.unmount()
    }
    wrapper = undefined
  })

  it('passes attributes to the input and class to the pill', () => {
    wrapper = mount(MQueryField, { props: { fields: FIELDS }, attrs: { class: 'mine', name: 'q', 'data-x': '1' } })
    expect(wrapper.classes()).toContain('mine')
    expect(wrapper.find('input').attributes()).toMatchObject({ name: 'q', 'data-x': '1' })
  })

  describe('chips', () => {
    const chips = () => wrapper!.findAll('[data-query-chip]')

    it('turns finished filters into chips, keeping the text as v-model', async () => {
      const { type, text, el } = setup({ chips: true }, 'foo status:open')
      expect(chips().map((c) => c.text())).toEqual(['StatusOpen'])
      expect(el.value).toBe('foo')
      // Only read so far: the order the app wrote stays
      expect(text.value).toBe('foo status:open')
      await type('foo author:ana')
      expect(chips()).toHaveLength(1)
      await type('foo author:ana ')
      expect(chips()).toHaveLength(2)
      expect(el.value).toBe('foo ')
      expect(text.value).toBe('status:open author:ana foo ')
    })

    it('picks a value from the list into a chip once', async () => {
      const { type, text, el } = setup({ chips: true })
      await type('status:')
      options()[0]!.click()
      await nextTick(); await nextTick()
      expect(chips()).toHaveLength(1)
      expect(el.value).toBe('')
      expect(text.value).toBe('status:open')
    })

    it('Backspace takes the last chip back as text; Delete on a chip removes it', async () => {
      const { key, text, el } = setup({ chips: true }, 'status:open author:ana')
      el.focus()
      el.setSelectionRange(0, 0)
      await key('Backspace')
      expect(el.value).toBe('author:ana')
      expect(chips()).toHaveLength(1)
      expect(text.value).toBe('status:open author:ana')
      el.setSelectionRange(0, 0)
      await key('ArrowLeft')
      expect(document.activeElement).toBe(chips()[0]!.element)
      await key('Delete', {}, chips()[0]!.element as HTMLElement)
      expect(text.value).toBe('author:ana')
      expect(document.activeElement).toBe(el)
    })

    it('gives a form the whole query', () => {
      wrapper = mount(MQueryField, { props: { fields: FIELDS, chips: true, modelValue: 'status:open x' }, attrs: { name: 'q' } })
      expect(wrapper.findAll('input[name=q]').map((i) => (i.element as HTMLInputElement).value)).toEqual(['status:open x'])
    })
  })
})
