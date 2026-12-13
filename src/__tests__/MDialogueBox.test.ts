import { describe, it, expect, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import MDialogueBox, { type DialogueLine } from '../components/MDialogueBox.vue'

let mounted: VueWrapper | null = null
afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
})

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect
const pe = (type: string, x: number, y: number, id = 1, pointerType = 'mouse') =>
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: id, pointerType, button: 0, bubbles: true })

// ── MDialogueBox ──────────────────────────────────────────────────────────

const LINES: DialogueLine[] = [
  { speaker: 'Ilsa', text: 'You came back.' },
  { speaker: 'Ilsa', text: 'Will you help?', choices: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no', next: 3 }] },
  { speaker: 'Ilsa', text: 'Thank you.' },
  { text: 'She turns away.' },
]

describe('MDialogueBox', () => {
  it('skips the typing, then advances; choices branch; the end is emitted', async () => {
    const idx = ref(0)
    const w = mount({
      setup: () => () => h(MDialogueBox, { lines: LINES, modelValue: idx.value, 'onUpdate:modelValue': (v: number) => (idx.value = v) }),
    }, { attachTo: document.body })
    mounted = w
    const d = w.findComponent(MDialogueBox)
    const box = w.get('section')
    expect(w.get('[data-speaker]').text()).toBe('Ilsa')
    await box.trigger('click') // finishes the line
    expect(w.get('[data-dialogue-text]').text()).toContain('You came back.')
    expect(w.find('[data-dialogue-next]').exists()).toBe(true)
    await box.trigger('keydown', { key: ' ' }) // next line
    expect(idx.value).toBe(1)
    await box.trigger('click')
    await nextTick()
    const choices = w.findAll('[data-choice]')
    expect(choices.map((c) => c.attributes('data-choice'))).toEqual(['yes', 'no'])
    expect(choices[0]!.text()).toContain('Yes')
    await choices[1]!.trigger('click')
    expect(d.emitted('choice')![0]![0]).toMatchObject({ choice: { value: 'no' }, index: 1 })
    expect(idx.value).toBe(3)
    await box.trigger('click')
    await box.trigger('click')
    expect(d.emitted('end')).toHaveLength(1)
    const history = (d.vm as unknown as { history: () => { index: number; choice?: { value: string } }[] }).history()
    expect(history.map((h) => h.index)).toEqual([0, 1, 3])
    expect(history[1]!.choice?.value).toBe('no')
  })
})
