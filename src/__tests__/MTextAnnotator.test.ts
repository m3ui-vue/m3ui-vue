import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import MTextAnnotator from '../components/MTextAnnotator.vue'
import type { TextAnnotation } from '../composables/textAnnotations'

const TEXT = 'Ana López 👩🏽‍💻 joined Northwind in Rome.\nBo stayed.'
const LABELS = [{ id: 'per', label: 'Person' }, { id: 'org', label: 'Company', color: 'tertiary' }, { id: 'loc', label: 'Place', shortcut: 'l' }]
const range = (word: string, label: string, id = word): TextAnnotation => ({ id, start: TEXT.indexOf(word), end: TEXT.indexOf(word) + word.length, label })

let wrapper: VueWrapper | undefined
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.getSelection()?.removeAllRanges()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function setup(props: Record<string, unknown> = {}, initial: TextAnnotation[] = [], proposed: TextAnnotation[] = [], slots = {}) {
  const list = ref(initial)
  const suggestions = ref(proposed)
  const selected = ref<string | null>(null)
  const active = ref<string | null>(null)
  const on = { onCreate: vi.fn(), onChange: vi.fn(), onRemove: vi.fn(), onAccept: vi.fn(), onReject: vi.fn() }
  const Host = defineComponent({
    setup: () => () => h(MTextAnnotator, {
      text: TEXT, labels: LABELS, ...on, ...props,
      modelValue: list.value, 'onUpdate:modelValue': (v: TextAnnotation[]) => (list.value = v),
      suggestions: suggestions.value, 'onUpdate:suggestions': (v: TextAnnotation[]) => (suggestions.value = v),
      selected: selected.value, 'onUpdate:selected': (v: string | null) => (selected.value = v),
      activeLabel: active.value, 'onUpdate:activeLabel': (v: string | null) => (active.value = v),
    }, slots),
  })
  wrapper = mount(Host, { attachTo: document.body })
  const el = wrapper.find('[role=textbox]').element as HTMLElement
  const wait = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); await nextTick(); await nextTick() }
  /** The DOM position of an offset, as a browser would give it */
  const pos = (offset: number): [Node, number] => {
    const parts = [...el.querySelectorAll<HTMLElement>('[data-s]')]
    const p = parts.filter((x) => Number(x.dataset.s) <= offset).pop()!
    return [p.firstChild!, offset - Number(p.dataset.s)]
  }
  const select = async (from: number, to: number, how: 'mouse' | 'touch' = 'mouse') => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: how, button: 0 }))
    document.getSelection()!.setBaseAndExtent(...pos(from), ...pos(to))
    document.dispatchEvent(new Event('selectionchange'))
    window.dispatchEvent(new PointerEvent('pointerup', { pointerType: how }))
    await wait(300)
  }
  const click = async (offset: number) => {
    document.getSelection()!.removeAllRanges()
    ;(pos(offset)[0].parentElement as HTMLElement).click()
    await wait()
  }
  const key = async (k: string, opts: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts })
    ;(document.activeElement ?? el).dispatchEvent(e)
    await wait()
    return e
  }
  return { list, suggestions, selected, active, on, el, select, click, key, wait }
}
const panel = () => document.body.querySelector<HTMLElement>('[role=dialog]')
const button = (text: string, root: ParentNode = panel()!) => [...root.querySelectorAll('button')].find((b) => (b.textContent! + b.getAttribute('aria-label')).includes(text))!
const words = (a: { start: number; end: number }) => TEXT.slice(a.start, a.end)

describe('MTextAnnotator', () => {
  it('holds exactly the text, tags and overlaps included', () => {
    for (const variant of ['highlight', 'underline', 'tag']) {
      const { el } = setup({ variant }, [range('Ana López', 'per'), range('López', 'org'), range('Rome', 'loc')], [range('Bo', 'per')])
      expect(el.textContent).toBe(TEXT)
      expect(el.querySelectorAll('mark')).toHaveLength(4)
      expect([...el.querySelectorAll('[data-tag]')].map((x) => x.getAttribute('data-tag'))).toEqual(variant === 'tag' ? ['Company', 'Person', 'Place', 'Person'] : [])
      wrapper!.unmount()
    }
    wrapper = undefined
  })

  it('annotates a mouse selection grown to whole words, after an emoji and between tags', async () => {
    const { select, list, on, selected } = setup({ variant: 'tag' }, [range('Ana López', 'per')])
    const n = TEXT.indexOf('Northwind')
    await select(n + 2, n + 5)
    expect(panel()!.getAttribute('aria-label')).toBe('Label the selection')
    button('Company').click()
    await nextTick()
    expect(list.value).toHaveLength(2)
    expect(words(list.value[1]!)).toBe('Northwind')
    expect(list.value[1]!.label).toBe('org')
    expect(on.onCreate).toHaveBeenCalledWith(list.value[1])
    expect(selected.value).toBeNull()
    expect(document.getSelection()!.toString()).toBe('')
  })

  it('takes a selection made backwards, and as made with snap="character"', async () => {
    const { select, list, key, el } = setup({ snap: 'character' })
    await select(7, 1)
    el.focus()
    await key('1')
    expect(words(list.value[0]!)).toBe('na Lóp')
  })

  it('annotates right away with a label kept pressed', async () => {
    const { select, list, active, wait } = setup()
    button('Place', wrapper!.element).click()
    await wait()
    expect(active.value).toBe('loc')
    await select(TEXT.indexOf('Rome'), TEXT.indexOf('Rome') + 4)
    expect(list.value.map(words)).toEqual(['Rome'])
    // The same again adds nothing
    await select(TEXT.indexOf('Rome'), TEXT.indexOf('Rome') + 4)
    expect(list.value).toHaveLength(1)
    expect(panel()).toBeNull()
  })

  it('waits for a touch selection to settle, and lets it be changed', async () => {
    const { select, el, wait, list } = setup()
    await select(0, 3, 'touch')
    expect(panel()).not.toBeNull()
    const sel = document.getSelection()!
    sel.setBaseAndExtent(el.querySelector('[data-s]')!.firstChild!, 0, el.querySelector('[data-s]')!.firstChild!, 9)
    document.dispatchEvent(new Event('selectionchange'))
    await wait(300)
    button('Person').click()
    await nextTick()
    expect(list.value.map(words)).toEqual(['Ana López'])
  })

  it('works with the keyboard alone', async () => {
    const { el, key, list, wait } = setup()
    el.focus()
    await key('ArrowRight', { ctrlKey: true })
    expect(document.getSelection()!.focusOffset).toBe(3)
    await key('Home', { ctrlKey: true })
    await key('ArrowRight', { shiftKey: true, ctrlKey: true })
    await key('ArrowRight', { shiftKey: true, ctrlKey: true })
    await key('1')
    expect(list.value.map(words)).toEqual(['Ana López'])
    // The caret goes on from its end: a space, and an emoji of several parts in one step
    await key('ArrowRight')
    await key('ArrowRight', { shiftKey: true })
    await wait(300)
    await key('l')
    expect(words(list.value[1]!)).toBe('👩🏽‍💻')
  })

  it('goes through annotations with Alt and the arrows, resizes with Shift, deletes with Delete', async () => {
    const { el, key, list, selected, on } = setup({}, [range('Rome', 'loc'), range('Ana', 'per')])
    el.focus()
    await key('ArrowDown', { altKey: true })
    expect(selected.value).toBe('Ana')
    await key('ArrowRight', { shiftKey: true })
    expect(words(list.value[1]!)).toBe('Ana López')
    expect(on.onChange).toHaveBeenCalledTimes(1)
    await key('ArrowRight', { shiftKey: true, altKey: true })
    expect(words(list.value[1]!)).toBe('López')
    await key('2')
    expect(list.value[1]!.label).toBe('org')
    await key('ArrowUp', { altKey: true })
    expect(selected.value).toBe('Rome')
    await key('Delete')
    expect(list.value.map((a) => a.id)).toEqual(['Ana'])
    expect(on.onRemove).toHaveBeenCalledTimes(1)
  })

  it('moves the focus into the panel and back', async () => {
    const { el, key, selected } = setup({}, [range('Ana', 'per')])
    el.focus()
    await key('Enter')
    expect(selected.value).toBe('Ana')
    await key('Enter')
    expect(panel()!.contains(document.activeElement)).toBe(true)
    await key('Escape')
    expect(selected.value).toBeNull()
    expect(document.activeElement).toBe(el)
  })

  it('chooses the innermost annotation, then the ones around it', async () => {
    const { click, selected } = setup({}, [range('Ana López', 'per'), range('López', 'org')])
    await click(5)
    expect(selected.value).toBe('López')
    await click(5)
    expect(selected.value).toBe('Ana López')
    await click(5)
    expect(selected.value).toBe('López')
    await click(TEXT.indexOf('joined'))
    expect(selected.value).toBeNull()
  })

  it('relabels, writes a note and deletes from the panel', async () => {
    const { click, list, wait } = setup({}, [range('Rome', 'loc')])
    await click(TEXT.indexOf('Rome'))
    button('Company').click()
    await wait()
    expect(list.value[0]!.label).toBe('org')
    const field = panel()!.querySelector('textarea')!
    field.value = 'The team?'
    field.dispatchEvent(new Event('input', { bubbles: true }))
    await wait()
    expect(list.value[0]!.note).toBe('The team?')
    // Digits typed in the note are the note's
    field.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))
    await wait()
    expect(list.value[0]!.label).toBe('org')
    button('Delete annotation').click()
    await wait()
    expect(list.value).toEqual([])
    expect(panel()).toBeNull()
  })

  it('accepts and rejects suggestions', async () => {
    const { click, list, suggestions, on, wait } = setup({}, [], [{ ...range('Rome', 'loc'), score: 0.87 }, range('Bo', 'per')])
    await click(TEXT.indexOf('Rome'))
    expect(panel()!.textContent).toContain('87%')
    button('Accept').click()
    await wait()
    expect(list.value.map(words)).toEqual(['Rome'])
    expect(on.onAccept).toHaveBeenCalledTimes(1)
    await click(TEXT.indexOf('Bo'))
    button('Reject').click()
    await wait()
    expect(suggestions.value).toEqual([])
    expect(list.value).toHaveLength(1)
    expect(on.onReject).toHaveBeenCalledTimes(1)
  })

  it('refuses overlaps when told to', async () => {
    const { select, list } = setup({ overlap: false }, [range('Ana López', 'per')])
    await select(4, 20)
    button('Company').click()
    await nextTick()
    expect(list.value).toHaveLength(1)
  })

  describe('handles', () => {
    /** Puts the point at an offset, whatever its coordinates */
    const under = (el: HTMLElement, offset: number) => {
      ;(document as unknown as { caretPositionFromPoint: unknown }).caretPositionFromPoint = () => {
        const p = [...el.querySelectorAll<HTMLElement>('[data-s]')].filter((x) => Number(x.dataset.s) <= offset).pop()!
        return { offsetNode: p.firstChild!, offset: offset - Number(p.dataset.s) }
      }
    }
    afterEach(() => { delete (document as unknown as { caretPositionFromPoint?: unknown }).caretPositionFromPoint })
    const ev = (type: string, id = 1) => new PointerEvent(type, { pointerId: id, button: 0, bubbles: true, cancelable: true })

    it('drag an end over whole words, saved once on release', async () => {
      const { el, click, list, on, wait } = setup({}, [range('Ana', 'per')])
      await click(1)
      const end = document.querySelector('.m3-annotation-handle-end')!
      end.dispatchEvent(ev('pointerdown'))
      under(el, 6)
      window.dispatchEvent(ev('pointermove'))
      await wait()
      expect(el.querySelector('mark')!.textContent).toBe('Ana López')
      expect(list.value.map(words)).toEqual(['Ana'])
      // Past its other end: stays
      under(el, 0)
      window.dispatchEvent(ev('pointermove'))
      window.dispatchEvent(ev('pointerup'))
      await wait()
      expect(list.value.map(words)).toEqual(['Ana López'])
      expect(on.onChange).toHaveBeenCalledTimes(1)
    })

    it.each(['Escape', 'pointercancel'])('%s puts it back', async (how) => {
      const { el, click, list, on, wait, selected } = setup({}, [range('Ana', 'per')])
      await click(1)
      document.querySelector('.m3-annotation-handle-end')!.dispatchEvent(ev('pointerdown'))
      under(el, 6)
      window.dispatchEvent(ev('pointermove'))
      if (how === 'Escape') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
      else window.dispatchEvent(ev('pointercancel'))
      await wait()
      expect(list.value.map(words)).toEqual(['Ana'])
      expect(on.onChange).not.toHaveBeenCalled()
      expect(selected.value).toBe('Ana')
      expect(el.querySelector('mark')!.textContent).toBe('Ana')
    })
  })

  it('only opens and reads when readonly', async () => {
    const { el, click, key, list, select } = setup({ readonly: true }, [{ ...range('Rome', 'loc'), note: 'Capital' }])
    expect(wrapper!.findAll('button')).toHaveLength(0)
    await click(TEXT.indexOf('Rome'))
    expect(panel()!.textContent).toContain('Capital')
    expect(panel()!.querySelectorAll('button, textarea')).toHaveLength(0)
    expect(document.querySelector('.m3-annotation-handle')).toBeNull()
    el.focus()
    await key('Delete')
    await key('1')
    await select(0, 3)
    expect(list.value).toHaveLength(1)
    expect(list.value[0]!.label).toBe('loc')
  })

  it('does nothing disabled', async () => {
    const { el, click, selected } = setup({ disabled: true }, [range('Rome', 'loc')])
    expect(el.hasAttribute('tabindex')).toBe(false)
    await click(TEXT.indexOf('Rome'))
    expect(selected.value).toBeNull()
  })

  it('draws an empty text, unknown labels and ranges that do not fit without complaint', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setup({ text: '' })
    wrapper!.unmount()
    const { el } = setup({}, [{ ...range('Rome', 'nope') }, { id: 'far', start: 500, end: 600, label: 'per' }, { id: 'none', start: 3, end: 3, label: 'per' }])
    expect(el.querySelectorAll('mark')).toHaveLength(1)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('gives the slots what they need', async () => {
    const { click, select, list, wait } = setup({}, [range('Rome', 'loc')], [], {
      popover: (s: { text: string; label: { name: string }; update: (c: object) => void }) => h('button', { onClick: () => s.update({ note: 'x' }) }, `${s.label.name} ${s.text}`),
      picker: (s: { text: string; annotate: (id: string) => void }) => h('button', { onClick: () => s.annotate('per') }, `Pick ${s.text}`),
    })
    await click(TEXT.indexOf('Rome'))
    button('Place Rome').click()
    await wait()
    expect(list.value[0]!.note).toBe('x')
    await select(0, 2)
    button('Pick Ana').click()
    await wait()
    expect(list.value).toHaveLength(2)
  })
})
