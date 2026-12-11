import { shapeNames, type ShapeName } from 'shape-morph'

// Shape names come from consumers (props, options, data read back from storage). shape-morph throws on a name it
// doesn't know, which inside a component's setup takes the whole view down with it: an unknown name draws a Circle
// and warns once per name instead.
const known = new Set<string>(shapeNames)
const warned = new Set<string>()

/** The name if shape-morph knows it, else 'Circle' (warning once per name) */
export function validShape(name: ShapeName | string, where = 'MShape'): ShapeName {
  if (known.has(name)) return name as ShapeName
  if (!warned.has(name)) {
    warned.add(name)
    console.warn(`[m3ui] ${where}: unknown shape "${String(name)}", drawing a Circle`)
  }
  return 'Circle'
}
