// Science components without dependencies. The element data (PubChem) and names (Wikidata) load on demand, so
// importing this entry costs only the components themselves
export { default as MPeriodicTable } from './components/MPeriodicTable.vue'
export {
  loadElements,
  loadElementNames,
  elementPosition,
  elementFromTuple,
  elementValue,
  ELEMENT_CATEGORIES,
  ELEMENT_PROPERTIES,
  ELEMENT_UNITS,
} from './composables/elements'
export type { ChemicalElement, ElementCategory, ElementProperty, ElementTuple } from './composables/elements'
