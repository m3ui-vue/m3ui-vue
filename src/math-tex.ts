// Typeset math: needs katex (an optional peer) and its stylesheet (`import 'katex/dist/katex.min.css'`). The rest
// of the math family (MFunctionPlot, MMatrix, the expression parser) is in /math, with no dependencies
export { default as MMath } from './components/MMath.vue'
export { default as MMathField, exprKeyGroups, texKeyGroups } from './components/MMathField.vue'
export type { MathKey, MathKeyGroup } from './components/MMathField.vue'
export { vMath } from './directives/vMath'
export type { MathOptions, MathValue } from './directives/vMath'
