import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MDiffViewer from '../components/MDiffViewer.vue'
import MSegmentedButton from '../components/MSegmentedButton.vue'

let width = 1000
let wrapper: VueWrapper | undefined
beforeEach(() => {
  width = 1000
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return (this as HTMLElement).classList.contains('m3-diff') ? width : 0 } })
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

const before = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n')
const after = before.replace('line 10', 'line ten').replace('line 20', 'line 20\nline 21')

describe('MDiffViewer', () => {
  it('counts changes and folds long unchanged stretches around them', async () => {
    wrapper = mount(MDiffViewer, { props: { original: before, modified: after, mode: 'unified', originalLabel: 'a.txt', modifiedLabel: 'b.txt' } })
    expect(wrapper.text()).toContain('a.txt')
    expect(wrapper.text()).toContain('+2')
    expect(wrapper.text()).toContain('−1')
    // Lines 1–6 fold (3 kept before line 10), 14–16 fold too (3 after, 3 before line 21's add)
    const folds = wrapper.findAll('button').filter((b) => b.text().includes('unchanged'))
    expect(folds.map((b) => b.text())).toEqual(['⋯ Show 6 unchanged lines', '⋯ Show 4 unchanged lines'])
    await folds[0]!.trigger('click')
    expect(wrapper.findAll('button').filter((b) => b.text().includes('unchanged'))).toHaveLength(1)
    expect(wrapper.text()).toContain('line 1')
  })

  it('highlights the changed words inside a changed line', () => {
    wrapper = mount(MDiffViewer, { props: { original: 'const total = price * qty', modified: 'const total = price * quantity', mode: 'unified' } })
    const marks = wrapper.findAll('span.rounded-xs')
    expect(marks.map((m) => m.text())).toEqual(['qty', 'quantity'])
    expect(marks[0]!.classes()).toContain('bg-error-container')
    expect(marks[1]!.classes()).toContain('bg-success-container')
  })

  it('shows removed and added lines facing each other side by side', () => {
    wrapper = mount(MDiffViewer, { props: { original: 'a\nb\nc', modified: 'a\nB\nc\nd', context: -1 } })
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(4)
    const cells = (i: number) => rows[i]!.findAll('td').map((c) => c.text())
    expect(cells(1)).toEqual(['2', 'b', '2', 'B'])
    expect(cells(3)).toEqual(['', '', '4', 'd'])
  })

  it('switches view from its toggle, and goes unified when narrow', async () => {
    wrapper = mount(MDiffViewer, { props: { original: 'a', modified: 'b' } })
    await new Promise((r) => setTimeout(r))
    wrapper.findComponent(MSegmentedButton).vm.$emit('update:modelValue', 'unified')
    expect(wrapper.emitted('update:mode')![0]).toEqual(['unified'])
    wrapper.unmount()
    width = 400
    wrapper = mount(MDiffViewer, { props: { original: 'a', modified: 'b' } })
    await new Promise((r) => setTimeout(r))
    expect(wrapper.findComponent(MSegmentedButton).exists()).toBe(false)
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('says when nothing changed', () => {
    wrapper = mount(MDiffViewer, { props: { original: 'same', modified: 'same' } })
    expect(wrapper.text()).toContain('No changes')
  })
})

describe('MDiffViewer highlight', () => {
  // A toy highlighter: wraps "const" in an hljs keyword span
  const highlight = (code: string) => code.replace(/const/g, '<span class="hljs-keyword">const</span>')

  it('renders the highlighter tokens with the word-diff marks over them, in both views', async () => {
    wrapper = mount(MDiffViewer, { props: { original: 'const a = 1\nend', modified: 'const a = 2\nend', mode: 'unified', highlight } })
    const keywords = wrapper.findAll('.hljs-keyword')
    expect(keywords).toHaveLength(2)
    expect(keywords.every((k) => k.text() === 'const')).toBe(true)
    const marks = wrapper.findAll('.bg-success-container')
    expect(marks.map((m) => m.text())).toEqual(['2'])
    expect(marks[0]!.classes()).toEqual(expect.arrayContaining(['rounded-s-xs', 'rounded-e-xs']))
    await wrapper.setProps({ mode: 'split' })
    expect(wrapper.findAll('.hljs-keyword').length).toBe(2)
    expect(wrapper.findAll('.bg-error-container').map((m) => m.text())).toEqual(['1'])
  })

  it('takes tokens per line and passes the language along', () => {
    const calls: (string | undefined)[] = []
    wrapper = mount(MDiffViewer, {
      props: {
        original: 'x', modified: 'y', mode: 'unified', language: 'ts',
        highlight: (code: string, lang?: string) => { calls.push(lang); return [[{ text: code, style: 'color: red' }]] },
      },
    })
    expect(calls).toEqual(['ts', 'ts'])
    expect(wrapper.findAll('span[style]').map((s) => s.text())).toEqual(['x', 'y'])
  })

  it('shows the plain line when the highlighter changed the text', () => {
    wrapper = mount(MDiffViewer, { props: { original: 'a', modified: 'b', mode: 'unified', highlight: () => 'zzz\nzzz' } })
    expect(wrapper.text()).toContain('a')
    expect(wrapper.text()).toContain('b')
  })
})

describe('MDiffViewer variant', () => {
  const twoLine = 'a\nb\nc\nd'
  const changed = 'a\nB\nC\nd'

  it('keeps the outlined look and segmented toggle by default', async () => {
    wrapper = mount(MDiffViewer, { props: { original: twoLine, modified: changed } })
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['rounded-md', 'border']))
    expect(wrapper.attributes('data-variant')).toBeUndefined()
    expect(wrapper.findComponent(MSegmentedButton).exists()).toBe(true)
    expect(wrapper.find('table').classes()).toContain('border-collapse')
  })

  it('expressive: tonal tile, count pills, connected toggle, hunks rounded at their run ends', async () => {
    wrapper = mount(MDiffViewer, { props: { original: twoLine, modified: changed, mode: 'unified', variant: 'expressive' } })
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['m3-editor-x', 'rounded-xl']))
    expect(wrapper.classes()).not.toContain('border')
    expect(wrapper.find('[data-diff-toggle]').exists()).toBe(true)
    expect(wrapper.findComponent(MSegmentedButton).exists()).toBe(false)
    expect(wrapper.find('[data-diff-stats]').html()).toContain('bg-success-container')
    expect(wrapper.find('table').classes()).toContain('border-separate')
    const removed = wrapper.findAll('tr[data-op="remove"]')
    expect(removed).toHaveLength(2)
    const first = removed[0]!.findAll('td')
    const last = removed[1]!.findAll('td')
    // The run's first row rounds its top corners, the last its bottom ones; the tone sits on the cells
    expect(first[0]!.classes()).toEqual(expect.arrayContaining(['rounded-ss-md', 'bg-error-container/60']))
    expect(first[0]!.classes()).not.toContain('rounded-es-md')
    expect(first.at(-1)!.classes()).toContain('rounded-se-md')
    expect(last[0]!.classes()).toContain('rounded-es-md')
    expect(last.at(-1)!.classes()).toContain('rounded-ee-md')
    expect(removed[0]!.classes()).not.toContain('bg-error-container/45')
  })

  it('expressive split: a gap column between the sides, pill fold rows', () => {
    const long = Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n')
    wrapper = mount(MDiffViewer, { props: { original: long, modified: long.replace('l10', 'L10'), variant: 'expressive-contained' } })
    expect(wrapper.classes()).toContain('m3-editor-x-contained')
    expect(wrapper.findAll('col')).toHaveLength(5)
    expect(wrapper.findAll('[data-diff-fold]').length).toBeGreaterThan(0)
    const cells = wrapper.findAll('td[data-op="add"]')
    expect(cells[0]!.classes()).toEqual(expect.arrayContaining(['rounded-se-md', 'rounded-ee-md']))
  })
})
