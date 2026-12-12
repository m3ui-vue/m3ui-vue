// Typeset math: needs katex (an optional peer) and its stylesheet (`import 'katex/dist/katex.min.css'`). The rest
// of the math family (MFunctionPlot, MMatrix, the expression parser) is in /math, with no dependencies
import katex from 'katex'
import { registerKatex, type KatexLoader } from './composables/_katex'

export { default as MMath } from './components/MMath.vue'
export { default as MMathField, exprKeyGroups, texKeyGroups } from './components/MMathField.vue'
export type { MathKey, MathKeyGroup } from './components/MMathField.vue'
export { vMath } from './directives/vMath'
export type { MathOptions, MathValue } from './directives/vMath'

/** This entry's KaTeX, as a loader for `MMarkdown`'s `math` prop: `<MMarkdown :math="loadKatex" />` */
export const loadKatex: KatexLoader = () => Promise.resolve(katex)
// `<MMarkdown math>` (true) uses it once this entry is imported anywhere in the app
registerKatex(loadKatex)
