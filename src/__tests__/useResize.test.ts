import { describe, it, expect, afterEach } from 'vitest'
import { ref } from 'vue'
import {
  handleOrientation,
  keyboardResize,
  resizeCursor,
  resizeRect,
  useResize,
  type ResizeHandle,
  type ResizeRect,
} from '../composables/_useResize'

const box: ResizeRect = { x: 100, y: 50, width: 200, height: 100 }

describe('resizeRect', () => {
  it('moves only the dragged edge, keeping the opposite one put', () => {
    expect(resizeRect(box, 'end', 30, 99)).toEqual({ x: 100, y: 50, width: 230, height: 100 })
    expect(resizeRect(box, 'bottom', 99, 20)).toEqual({ x: 100, y: 50, width: 200, height: 120 })
    // start / top grow the other way: the position moves by what the size gains
    expect(resizeRect(box, 'start', -30, 0)).toEqual({ x: 70, y: 50, width: 230, height: 100 })
    expect(resizeRect(box, 'top', 0, -20)).toEqual({ x: 100, y: 30, width: 200, height: 120 })
  })

  it('resizes both ways from each corner', () => {
    const cases: [ResizeHandle, ResizeRect][] = [
      ['bottom-end', { x: 100, y: 50, width: 210, height: 110 }],
      ['bottom-start', { x: 110, y: 50, width: 190, height: 110 }],
      ['top-end', { x: 100, y: 60, width: 210, height: 90 }],
      ['top-start', { x: 110, y: 60, width: 190, height: 90 }],
    ]
    for (const [handle, rect] of cases) expect(resizeRect(box, handle, 10, 10)).toEqual(rect)
  })

  it('flips start and end right to left', () => {
    // end is the left edge: dragging it left grows the box and moves its left
    expect(resizeRect(box, 'end', -30, 0, {}, true)).toEqual({ x: 70, y: 50, width: 230, height: 100 })
    expect(resizeRect(box, 'start', 30, 0, {}, true)).toEqual({ x: 100, y: 50, width: 230, height: 100 })
    expect(resizeRect(box, 'bottom-end', -10, 10, {}, true)).toEqual({ x: 90, y: 50, width: 210, height: 110 })
  })

  it('keeps within min and max, without the fixed edge moving', () => {
    const c = { minWidth: 150, maxWidth: 260, minHeight: 80, maxHeight: 140 }
    expect(resizeRect(box, 'end', 500, 0, c).width).toBe(260)
    expect(resizeRect(box, 'end', -500, 0, c).width).toBe(150)
    expect(resizeRect(box, 'start', 500, 0, c)).toEqual({ x: 150, y: 50, width: 150, height: 100 })
    expect(resizeRect(box, 'top', 0, -500, c)).toEqual({ x: 100, y: 10, width: 200, height: 140 })
    expect(resizeRect(box, 'bottom-end', -500, -500, c)).toMatchObject({ width: 150, height: 80 })
    // Never negative, even without a minimum
    expect(resizeRect(box, 'end', -900, 0).width).toBe(0)
  })

  it('snaps sizes to the step', () => {
    expect(resizeRect(box, 'end', 13, 0, { step: 20 }).width).toBe(220)
    expect(resizeRect(box, 'end', 9, 0, { step: 20 }).width).toBe(200)
    expect(resizeRect(box, 'bottom-end', 33, 48, { step: 25 })).toMatchObject({ width: 225, height: 150 })
    // Left side: the right edge stays put
    expect(resizeRect(box, 'start', -13, 0, { step: 20 })).toEqual({ x: 80, y: 50, width: 220, height: 100 })
  })

  it('locks the aspect ratio, led by the axis that changed most', () => {
    const c = { aspectRatio: 2 }
    expect(resizeRect(box, 'end', 100, 0, c)).toEqual({ x: 100, y: 50, width: 300, height: 150 })
    expect(resizeRect(box, 'bottom', 0, 50, c)).toEqual({ x: 100, y: 50, width: 300, height: 150 })
    // Corner: the height grew by 50% and the width by 5%: the height leads
    expect(resizeRect(box, 'bottom-end', 10, 50, c)).toMatchObject({ width: 300, height: 150 })
    expect(resizeRect(box, 'bottom-end', 100, 5, c)).toMatchObject({ width: 300, height: 150 })
    // Top-start: grows up and to the left
    expect(resizeRect(box, 'top-start', -100, 0, c)).toEqual({ x: 0, y: 0, width: 300, height: 150 })
  })

  it('keeps both sides within their limits when the ratio is locked', () => {
    // maxHeight 120 caps the width at 240 even though maxWidth allows more
    const c = { aspectRatio: 2, maxWidth: 400, maxHeight: 120, minHeight: 60 }
    expect(resizeRect(box, 'end', 300, 0, c)).toMatchObject({ width: 240, height: 120 })
    expect(resizeRect(box, 'end', -300, 0, c)).toMatchObject({ width: 120, height: 60 })
  })

  it('grows a locked top / bottom edge toward the end, which is the left right to left', () => {
    expect(resizeRect(box, 'bottom', 0, 50, { aspectRatio: 2 }, true)).toEqual({ x: 0, y: 50, width: 300, height: 150 })
  })
})

describe('keyboardResize', () => {
  const opts = { step: 10, largeStep: 50 }
  const key = (k: string, shiftKey = false) => ({ key: k, shiftKey })

  it('moves an edge the way the arrow points, only along its axis', () => {
    expect(keyboardResize(box, 'end', key('ArrowRight'), {}, opts)?.width).toBe(210)
    expect(keyboardResize(box, 'end', key('ArrowLeft', true), {}, opts)?.width).toBe(150)
    expect(keyboardResize(box, 'end', key('ArrowUp'), {}, opts)).toBeNull()
    expect(keyboardResize(box, 'bottom', key('ArrowDown'), {}, opts)?.height).toBe(110)
    expect(keyboardResize(box, 'top', key('ArrowUp'), {}, opts)).toEqual({ x: 100, y: 40, width: 200, height: 110 })
    expect(keyboardResize(box, 'bottom-end', key('ArrowLeft'), {}, opts)).toMatchObject({ width: 190, height: 100 })
    expect(keyboardResize(box, 'end', key('a'), {}, opts)).toBeNull()
  })

  it('reads arrows physically right to left: ArrowRight on the end edge (the left one) shrinks', () => {
    expect(keyboardResize(box, 'end', key('ArrowRight'), {}, { ...opts, rtl: true })).toEqual({ x: 110, y: 50, width: 190, height: 100 })
    expect(keyboardResize(box, 'end', key('ArrowLeft'), {}, { ...opts, rtl: true })?.width).toBe(210)
  })

  it('jumps to the limits with Home and End', () => {
    const c = { minWidth: 80, maxWidth: 320, minHeight: 40 }
    expect(keyboardResize(box, 'end', key('Home'), c, opts)?.width).toBe(80)
    expect(keyboardResize(box, 'start', key('End'), c, opts)).toEqual({ x: -20, y: 50, width: 320, height: 100 })
    expect(keyboardResize(box, 'bottom-end', key('Home'), c, opts)).toMatchObject({ width: 80, height: 40 })
    // No maximum height: End does nothing on the bottom edge
    expect(keyboardResize(box, 'bottom', key('End'), c, opts)).toBeNull()
  })
})

describe('handle helpers', () => {
  it('gives each handle its cursor, mirrored right to left', () => {
    expect(resizeCursor('end')).toBe('ew-resize')
    expect(resizeCursor('top')).toBe('ns-resize')
    expect(resizeCursor('bottom-end')).toBe('nwse-resize')
    expect(resizeCursor('bottom-start')).toBe('nesw-resize')
    expect(resizeCursor('bottom-end', true)).toBe('nesw-resize')
    expect(resizeCursor('top-start', true)).toBe('nesw-resize')
  })

  it('orients edge handles as separators, corners have none', () => {
    expect(handleOrientation('start')).toBe('vertical')
    expect(handleOrientation('bottom')).toBe('horizontal')
    expect(handleOrientation('top-end')).toBeNull()
  })
})

describe('useResize', () => {
  afterEach(() => { document.body.innerHTML = '' })

  function setup(constraints = {}) {
    const el = document.createElement('div')
    const handle = document.createElement('span')
    el.appendChild(handle)
    document.body.appendChild(el)
    const rect = ref<ResizeRect>({ x: 0, y: 0, width: 200, height: 100 })
    const log: string[] = []
    const r = useResize({
      target: el,
      rect: () => rect.value,
      constraints: () => constraints,
      onStart: () => log.push('start'),
      onResize: (next) => { rect.value = next; log.push('resize') },
      onEnd: (_r, _h, cancelled) => log.push(cancelled ? 'cancel' : 'end'),
    })
    handle.addEventListener('pointerdown', (e) => r.onPointerDown(e as PointerEvent, 'bottom-end'))
    return { handle, rect, log, r }
  }
  const pe = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
    new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, ...init })

  it('follows the pointer from where it pressed and ends on release', () => {
    const { handle, rect, log, r } = setup()
    handle.dispatchEvent(pe('pointerdown', 10, 10))
    expect(r.resizing.value).toBe('bottom-end')
    expect(document.body.style.cursor).toBe('nwse-resize')
    window.dispatchEvent(pe('pointermove', 40, 30))
    expect(rect.value).toMatchObject({ width: 230, height: 120 })
    window.dispatchEvent(pe('pointerup', 40, 30))
    expect(r.resizing.value).toBeNull()
    expect(document.body.style.cursor).toBe('')
    expect(log).toEqual(['start', 'resize', 'end'])
  })

  it('locks the ratio the box had while Shift is held', () => {
    const { handle, rect } = setup()
    handle.dispatchEvent(pe('pointerdown', 0, 0))
    window.dispatchEvent(pe('pointermove', 100, 0, { shiftKey: true }))
    expect(rect.value).toMatchObject({ width: 300, height: 150 })
    window.dispatchEvent(pe('pointermove', 100, 0))
    expect(rect.value).toMatchObject({ width: 300, height: 100 })
    window.dispatchEvent(pe('pointerup', 100, 0))
  })

  it('puts the size back on Escape', () => {
    const { handle, rect, log } = setup()
    handle.dispatchEvent(pe('pointerdown', 0, 0))
    window.dispatchEvent(pe('pointermove', 50, 50))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(rect.value).toEqual({ x: 0, y: 0, width: 200, height: 100 })
    expect(log).toEqual(['start', 'resize', 'resize', 'cancel'])
    // Released: further moves do nothing
    window.dispatchEvent(pe('pointermove', 90, 90))
    expect(rect.value.width).toBe(200)
  })

  it('ignores a right click', () => {
    const { handle, r } = setup()
    handle.dispatchEvent(pe('pointerdown', 0, 0, { button: 2, pointerType: 'mouse' }))
    expect(r.resizing.value).toBeNull()
  })
})
