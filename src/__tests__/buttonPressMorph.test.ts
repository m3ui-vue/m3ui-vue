import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import MButton from '../components/MButton.vue'
import MIconButton from '../components/MIconButton.vue'

// Compose's `shapes` overloads (Button.kt / IconButton.kt shapeByInteraction): the corners close to the tier's
// PressedContainerShape while pressed, on DefaultEffects (no bounce)
const settle = () => new Promise((r) => setTimeout(r, 700))
const radius = (w: { element: Element }) => parseFloat((w.element as HTMLElement).style.borderRadius)

describe('MButton morph', () => {
  it('starts at the resting shape and closes to the pressed one while pressed', async () => {
    const w = mount(MButton, { props: { morph: true, size: 'md' }, slots: { default: 'Go' } })
    expect(radius(w)).toBe(28)
    await w.trigger('pointerdown')
    await settle()
    expect(radius(w)).toBeCloseTo(12, 0)
    await w.trigger('pointerup')
    await settle()
    expect(radius(w)).toBeCloseTo(28, 0)
  })
  it('rests at the square shape when squared, and a key press morphs it too', async () => {
    const w = mount(MButton, { props: { morph: true, size: 'lg', shape: 'squared' }, slots: { default: 'Go' } })
    expect(radius(w)).toBe(28)
    await w.trigger('keydown', { key: 'Enter' })
    await settle()
    expect(radius(w)).toBeCloseTo(16, 0)
  })
  it('stays static without morph, or when disabled', async () => {
    const plain = mount(MButton, { slots: { default: 'Go' } })
    await plain.trigger('pointerdown'); await settle()
    expect((plain.element as HTMLElement).style.borderRadius).toBe('')
    const off = mount(MButton, { props: { morph: true, disabled: true }, slots: { default: 'Go' } })
    await off.trigger('pointerdown'); await settle()
    expect(radius(off)).toBe(20)
  })
})

describe('MIconButton morph', () => {
  it('morphs a plain icon button on press', async () => {
    const w = mount(MIconButton, { props: { icon: 'x', morph: true } })
    expect(radius(w)).toBe(20)
    await w.trigger('pointerdown')
    await settle()
    expect(radius(w)).toBeCloseTo(8, 0)
  })
})
