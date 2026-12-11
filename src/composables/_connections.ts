// MConnectionLayer's model: the ports registered in it, the connections between them and the rules that decide
// whether two ports may be connected. Pure functions, so they're tested without mounting.
import type { InjectionKey, Ref } from 'vue'
import type { PortLook, PortPlacement } from './_ports'

/** A wire between two MConnectionPorts, by their ids. Extra fields are kept as they are */
export interface PortConnection {
  /** Its id; one is made up when a wire is drawn (`source->target`) */
  id?: string
  /** The port it leaves from */
  source: string
  /** The port it arrives at */
  target: string
  /** An M3 role (`primary`, `tertiary`, …) or any CSS color; default `outline` */
  color?: string
  /** Drawn dashed */
  dashed?: boolean
  /** Can't be deleted from the keyboard */
  deletable?: boolean
  [key: string]: unknown
}

/** What a port tells its layer */
export interface ConnectionPortInfo {
  id: string
  /** `source`: wires leave it; `target`: they arrive; `both`: either (the port a wire is drawn from is its source) */
  type: 'source' | 'target' | 'both'
  /** The kind of value it carries (`number`, `audio`, …) */
  kind?: string
  /** For a port that takes wires: the kinds it takes besides its own (`'*'`: any) */
  accepts?: string[]
  /** The most wires it takes */
  max: number
  /** Ports of one group (one card, one list) never connect to each other */
  group?: string
  connectable: boolean
  /** What screen readers call it */
  label: string
  /** Its side, physical: wires leave and arrive there */
  side: PortPlacement
}

/** How a source and a target port pair up, or null when they can't (same port, same group, two sources…) */
export function orient(a: ConnectionPortInfo, b: ConnectionPortInfo): { source: ConnectionPortInfo; target: ConnectionPortInfo } | null {
  if (a.id === b.id || (a.group != null && a.group === b.group)) return null
  if (a.type === 'source') return b.type === 'source' ? null : { source: a, target: b }
  if (a.type === 'target') return b.type === 'target' ? null : { source: b, target: a }
  return b.type === 'source' ? { source: b, target: a } : { source: a, target: b }
}

/** Whether a port takes a value of a kind: its own kind or one it accepts; a port or a value without a kind goes with anything */
export function acceptsKind(port: ConnectionPortInfo, kind: string | undefined): boolean {
  if (kind == null || port.accepts?.includes('*')) return true
  if (port.kind == null && !port.accepts?.length) return true
  return kind === port.kind || !!port.accepts?.includes(kind)
}

const countOf = (connections: readonly PortConnection[], id: string) => connections.reduce((n, c) => n + (c.source === id || c.target === id ? 1 : 0), 0)
const samePair = (c: PortConnection, s: string, t: string) => (c.source === s && c.target === t) || (c.source === t && c.target === s)

/**
 * The connection a wire from `from` dropped on `to` makes, and whether it's allowed: complementary types, a kind
 * the target takes, no duplicate, room left on both ports (`max`), then the consumer's own rule.
 */
export function checkConnection(
  from: ConnectionPortInfo,
  to: ConnectionPortInfo,
  connections: readonly PortConnection[],
  rule?: (c: PortConnection, ports: { source: ConnectionPortInfo; target: ConnectionPortInfo }) => boolean,
): { connection: PortConnection; valid: boolean } | null {
  const pair = orient(from, to)
  if (!pair || !from.connectable || !to.connectable) return null
  const connection: PortConnection = { source: pair.source.id, target: pair.target.id }
  const valid = acceptsKind(pair.target, pair.source.kind)
    && !connections.some((c) => samePair(c, connection.source, connection.target))
    && countOf(connections, from.id) < from.max
    && countOf(connections, to.id) < to.max
    && (rule ? rule(connection, pair) : true)
  return { connection, valid }
}

export const connectionKey = (c: PortConnection) => c.id ?? `${c.source}->${c.target}`

export interface ConnectionLayerContext {
  register(id: () => string, el: HTMLElement, info: () => ConnectionPortInfo): () => void
  /** A port's rules or label changed: measure again */
  refresh(): void
  lookOf(id: string): PortLook
  onPortDown(id: string, e: PointerEvent): void
  onPortKey(id: string, e: KeyboardEvent): void
  /** The port picked with the keyboard, waiting for its other end */
  picked: Ref<string | null>
}
export const CONNECTION_LAYER_KEY: InjectionKey<ConnectionLayerContext> = Symbol('m3-connection-layer')
