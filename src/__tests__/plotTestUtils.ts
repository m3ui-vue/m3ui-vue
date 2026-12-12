// Helpers for the math plane tests: a size for the plot box (happy-dom has no layout) and a 2D context that records
// nothing, so drawing code runs
export function sizePlot(cls: string, w: number, h: number) {
  const proto = HTMLElement.prototype
  const cw = Object.getOwnPropertyDescriptor(proto, 'clientWidth')
  const ch = Object.getOwnPropertyDescriptor(proto, 'clientHeight')
  Object.defineProperty(proto, 'clientWidth', { configurable: true, get() { return this.classList?.contains(cls) ? w : 0 } })
  Object.defineProperty(proto, 'clientHeight', { configurable: true, get() { return this.classList?.contains(cls) ? h : 0 } })
  return () => {
    if (cw) Object.defineProperty(proto, 'clientWidth', cw)
    if (ch) Object.defineProperty(proto, 'clientHeight', ch)
  }
}

export function fakeCanvas() {
  const proto = HTMLCanvasElement.prototype
  const original = proto.getContext
  const calls: string[] = []
  const ctx: Record<string, unknown> = new Proxy({}, {
    get(target: Record<string, unknown>, key: string) {
      if (key in target) return target[key]
      if (key === 'createImageData' || key === 'getImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
      if (key === 'measureText') return () => ({ width: 10 })
      return (..._args: unknown[]) => { calls.push(key) }
    },
    set(target: Record<string, unknown>, key: string, value: unknown) { target[key] = value; return true },
  })
  proto.getContext = function () { return ctx } as typeof proto.getContext
  return Object.assign(() => { proto.getContext = original }, { calls })
}
