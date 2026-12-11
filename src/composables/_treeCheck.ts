/*
 * Internal (not exported from index.ts): the tri-state checking of a tree of options, as plain functions over node
 * keys so any hierarchical select can use it (MCascader; MTreeSelect keeps the same rules in its own script for now).
 *
 * The checked state lives in the set of checked *leaves*: a branch is on when all its leaves are, mixed when some
 * are. A node whose children aren't known yet (still to load) counts as its own leaf. Checking a branch checks its
 * enabled leaves; disabled ones keep their state. What goes in the model for a set of checked leaves depends on the
 * strategy:
 * - `'child'`: only the checked leaves, never a branch;
 * - `'parent'`: a fully checked branch alone, in place of its descendants (the topmost fully checked node of each
 *   branch);
 * - `'all'`: every fully checked node, branches and leaves.
 * A partly checked branch is never in the model.
 */

export type TreeCheckStrategy = 'all' | 'parent' | 'child'

export interface TreeCheckNode<K> {
  /** Child keys, in order (empty or undefined for a leaf) */
  kids?: readonly K[]
  /** The leaves under it (itself for a leaf) */
  leaves: readonly K[]
  /** Disabled itself or under a disabled branch */
  disabled: boolean
}

/** A node's checkbox: all its leaves checked, some, or none */
export function checkStateOf<K>(node: TreeCheckNode<K>, checked: ReadonlySet<K>): 'on' | 'off' | 'mixed' {
  let n = 0
  for (const l of node.leaves) if (checked.has(l)) n++
  return n === 0 ? 'off' : n === node.leaves.length ? 'on' : 'mixed'
}

/**
 * The checked leaves after toggling a node: its enabled leaves all on (or off with `on: false`; by default the
 * opposite of whether they're all on now). `null` when nothing changes (a disabled node, no enabled leaves)
 */
export function toggleChecked<K>(
  node: TreeCheckNode<K>,
  checked: ReadonlySet<K>,
  nodeOf: (key: K) => TreeCheckNode<K> | undefined,
  on?: boolean,
): Set<K> | null {
  if (node.disabled) return null
  const enabled = node.leaves.filter((l) => !nodeOf(l)?.disabled)
  if (!enabled.length) return null
  const next = new Set(checked)
  const check = on ?? !enabled.every((l) => next.has(l))
  for (const l of enabled) { if (check) next.add(l); else next.delete(l) }
  return next
}

/** The keys a set of checked leaves puts in the model, by `strategy`, in tree order */
export function checkedKeys<K>(
  roots: readonly K[],
  order: readonly K[],
  nodeOf: (key: K) => TreeCheckNode<K> | undefined,
  checked: ReadonlySet<K>,
  strategy: TreeCheckStrategy,
): K[] {
  const full = (k: K) => {
    const n = nodeOf(k)
    return !!n && n.leaves.every((l) => checked.has(l))
  }
  if (strategy === 'all') return order.filter(full)
  if (strategy === 'parent') {
    const out: K[] = []
    const walk = (keys: readonly K[]) => {
      for (const k of keys) {
        if (full(k)) out.push(k)
        else if (nodeOf(k)?.kids?.length) walk(nodeOf(k)!.kids!)
      }
    }
    walk(roots)
    return out
  }
  return order.filter((k) => !nodeOf(k)?.kids?.length && checked.has(k))
}
