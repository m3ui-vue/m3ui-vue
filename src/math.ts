// The math family without dependencies: expressions, the plotter, the matrix editor. Typesetting (MMath,
// MMathField, v-math) needs KaTeX and lives in /math-tex, so apps that only plot don't have to install it
export { default as MFunctionPlot } from './components/MFunctionPlot.vue'
export type { PlotFunction, PlotPoint, PlotViewport } from './components/MFunctionPlot.vue'
export { default as MMatrix } from './components/MMatrix.vue'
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
