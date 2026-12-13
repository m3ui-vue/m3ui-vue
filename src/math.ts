// The math family without dependencies: expressions, the plotter, the matrix editor, descriptive statistics. Typesetting (MMath,
// MMathField, v-math) needs KaTeX and lives in /math-tex, so apps that only plot don't have to install it
export { default as MFunctionPlot } from './components/MFunctionPlot.vue'
export type { PlotFunction, PlotPoint, PlotViewport } from './components/MFunctionPlot.vue'
export { default as MMatrix } from './components/MMatrix.vue'
export { default as MStatsSummary } from './components/MStatsSummary.vue'
export { default as MHistogram } from './components/MHistogram.vue'
export { default as MBoxPlot } from './components/MBoxPlot.vue'
export type { BoxPlotGroup } from './components/MBoxPlot.vue'
export { default as MPlot3D } from './components/MPlot3D.vue'
export type { Plot3DCamera, Plot3DSurface } from './components/MPlot3D.vue'
export { default as MVectorField } from './components/MVectorField.vue'
export type { VectorFieldSeed } from './components/MVectorField.vue'
export { default as MComplexPlane } from './components/MComplexPlane.vue'
export type { ComplexPoint, ComplexOperation } from './components/MComplexPlane.vue'
export { default as MGeometryBoard } from './components/MGeometryBoard.vue'
export type { GeoTool } from './components/MGeometryBoard.vue'
export {
  solveGeometry,
  geoDependencies,
  geoDependents,
  intersectLines,
  intersectLineCircle,
  intersectCircles,
  polygonArea,
} from './composables/geometry'
export type { GeoObject, GeoObjectType, GeoShape, GeoSolution } from './composables/geometry'
export { default as MGraph } from './components/MGraph.vue'
export { default as MProofSteps } from './components/MProofSteps.vue'
export type { ProofStep } from './components/MProofSteps.vue'
export { layoutForce as graphLayoutForce, layoutCircular as graphLayoutCircular, graphShortestPath, graphDegrees } from './composables/graph'
export type { GraphNode, GraphEdge, GraphPositions, ForceOptions as GraphForceOptions } from './composables/graph'
export { useMathExpr } from './composables/useMathExpr'
export {
  parseMath,
  evaluateMath,
  compileMath,
  mathToString,
  mathToTeX,
  mathVariables,
  simplifyMath,
  derivativeMath,
  integrate,
  findRoots,
  numericDerivative,
  mathFunctions,
  mathConstants,
  MathExprError,
} from './composables/mathExpr'
export type { MathNode, MathParseOptions, MathScope } from './composables/mathExpr'
export {
  matrixDeterminant,
  matrixInverse,
  matrixInverseSteps,
  matrixRref,
  matrixRank,
  matrixTranspose,
  matrixMultiply,
  matrixAdd,
  matrixIdentity,
  matrixToTeX,
  formatMatrixValue,
  toFraction,
} from './composables/matrix'
export type { Matrix, MatrixStep, RrefResult } from './composables/matrix'
export {
  statsSummary,
  sortedValues,
  quantile,
  quantileSorted,
  mean,
  median,
  mode,
  standardDeviation,
  normalPdf,
  binCount,
  histogramEdges,
  histogram,
  boxPlotStats,
} from './composables/stats'
export type { StatsSummary, StatKey, HistogramBinning, HistogramOptions, HistogramBin, BoxPlotStats } from './composables/stats'
export { useUnits } from './composables/useUnits'
export type { UseUnitsOptions } from './composables/useUnits'
export {
  units,
  unitCategories,
  unitsOf,
  findUnit,
  convertUnit,
  convertAll,
  bestUnit,
  formatUnit,
  formatNumber,
  parseQuantity,
} from './composables/units'
export type { UnitCategory, UnitDef, UnitFormatOptions } from './composables/units'
export { default as MTruthTable } from './components/MTruthTable.vue'
export {
  parseLogic,
  evaluateLogic,
  logicVariables,
  logicToString,
  logicSubexpressions,
  logicCombinations,
  truthTable,
  LogicExprError,
} from './composables/logicExpr'
export type { LogicNode, LogicOp, TruthTable } from './composables/logicExpr'
export { default as MNumberLine } from './components/MNumberLine.vue'
export type { NumberLinePoint, NumberLineInterval } from './components/MNumberLine.vue'
export { default as MUnitCircle, exactTrig, piFraction } from './components/MUnitCircle.vue'
export type { TrigProjection } from './components/MUnitCircle.vue'
export { default as MFractionBar } from './components/MFractionBar.vue'
export { default as MCalculator } from './components/MCalculator.vue'
export type { CalculatorEntry } from './components/MCalculator.vue'
export { default as MAutomaton } from './components/MAutomaton.vue'
export type { AutomatonTool } from './components/MAutomaton.vue'
export {
  runAutomaton,
  acceptsAutomaton,
  automatonStep,
  automatonAlphabet,
  automatonKind,
  isCompleteAutomaton,
  epsilonClosure,
  tokenizeInput,
  transitionSymbols,
  isEpsilon,
  determinizeAutomaton,
  minimizeAutomaton,
  completeAutomaton,
  mergeTransitions,
  EPSILON,
} from './composables/automaton'
export type { Automaton, AutomatonState, AutomatonTransition, AutomatonStep, AutomatonRun } from './composables/automaton'
