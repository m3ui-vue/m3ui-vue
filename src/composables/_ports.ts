// The port core shared by MFlowHandle (ports on MFlow nodes) and MConnectionPort (ports anywhere in an
// MConnectionLayer): where a port sits on its box, how it looks in each state of a connection drag, where its center
// is, which side a wire leaves it from, the nearest port to a pointer, and the wire's path between two ports.
import { getBezierPath, getSmoothStepPath, getStepPath, getStraightPath, type FlowEdgePath, type FlowEdgePathParams, type FlowPosition, type FlowStepCenter } from './flowPaths'

export type PortSide = FlowPosition
export type PortPlacement = PortSide | 'auto'
/** How a wire is routed between two ports */
export type PortRoute = 'bezier' | 'smoothstep' | 'step' | 'straight'

/** Classes that center a port on a side of its (positioned) box, or in its middle for 'auto' */
export const PORT_PLACE: Record<PortPlacement, string> = {
  auto: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
  top: 'top-0 left-1/2 -translate-x-1/2 -translate-y-1/2',
  right: 'top-1/2 right-0 translate-x-1/2 -translate-y-1/2',
  bottom: 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2',
  left: 'top-1/2 left-0 -translate-x-1/2 -translate-y-1/2',
}

/** A port's radius: wires' arrowheads stop at its rim */
export const PORT_RADIUS = 5

/**
 * The look of a port: `idle`; `target` a valid place to drop the wire being drawn; `valid`/`invalid` the port the
 * wire is over; `picked` the port a wire is being drawn from (or picked with the keyboard); `connected` idle with a
 * wire on it.
 */
export type PortLook = 'idle' | 'target' | 'valid' | 'invalid' | 'picked' | 'connected'

/** The dot's classes (size, shape, state colors), without its placement */
export function portDotClasses(look: PortLook, connectable: boolean): string[] {
  const base = 'size-2.5 rounded-full border-2 transition-[background-color,border-color,scale,opacity,box-shadow] duration-150 motion-reduce:transition-none before:absolute before:-inset-2.5 before:rounded-full'
  const state = {
    idle: 'border-outline bg-surface',
    connected: 'border-primary bg-surface',
    target: 'scale-125 border-primary bg-primary-container',
    valid: 'scale-150 border-primary bg-primary',
    invalid: 'scale-125 border-error bg-error-container',
    picked: 'scale-150 border-primary bg-primary ring-4 ring-primary/24',
  }[look]
  return [base, state, connectable ? 'cursor-crosshair hover:scale-125 hover:border-primary' : 'opacity-0']
}

/** An element's center relative to a box's corner, divided by the box's scale (a zoomed layer) */
export function portCenter(el: Element, origin: { left: number; top: number }, scale = 1): { x: number; y: number } {
  const r = el.getBoundingClientRect()
  return { x: (r.left + r.width / 2 - origin.left) / scale, y: (r.top + r.height / 2 - origin.top) / scale }
}

/** The side of a point facing another */
export function sideToward(from: { x: number; y: number }, to: { x: number; y: number }): PortSide {
  const dx = to.x - from.x
  const dy = to.y - from.y
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top'
}

/** A port's side for one wire: its own, or for 'auto' the one facing the wire's other end */
export const resolveSide = (side: PortPlacement, at: { x: number; y: number }, toward: { x: number; y: number } | null, type: 'source' | 'target'): PortSide =>
  side !== 'auto' ? side : toward ? sideToward(at, toward) : type === 'source' ? 'right' : 'left'

export const OPPOSITE_SIDE: Record<PortSide, PortSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

/** The wire's path for a route */
export function portPath(route: string | undefined, p: FlowEdgePathParams & FlowStepCenter & { offset?: number; borderRadius?: number }): FlowEdgePath {
  switch (route) {
    case 'smoothstep': return getSmoothStepPath(p)
    case 'step': return getStepPath(p)
    case 'straight': return getStraightPath(p)
    default: return getBezierPath(p)
  }
}

/** The closest of some points to (x, y) within a radius */
export function nearestPort<T extends { x: number; y: number }>(ports: Iterable<T>, x: number, y: number, radius: number): { port: T; d: number } | null {
  let best: { port: T; d: number } | null = null
  for (const port of ports) {
    const d = Math.hypot(port.x - x, port.y - y)
    if (d <= radius && (!best || d < best.d)) best = { port, d }
  }
  return best
}

// Declarative look: an M3 role reads its token, anything else is a CSS color
const ROLE = /^(primary|secondary|tertiary|error|outline|outline-variant|on-surface|on-surface-variant|inverse-surface|inverse-primary)(-container)?$/
/** A wire's stroke: an M3 role (`primary`, `tertiary-container`, …) as its token, any other string as a CSS color, none `outline` */
export const wireColor = (c: string | undefined) => (c ? (ROLE.test(c) ? `var(--color-${c})` : c) : 'var(--color-outline)')
