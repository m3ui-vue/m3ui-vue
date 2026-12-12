import { ref } from 'vue'
import { useDebounce } from './useDebounce'

/**
 * Internal (not exported from index.ts): the typed search of the autocompletes (MAutocomplete, MMultiAutocomplete), in
 * the field and in the modal list. `search` / `modalSearch` are the text as typed (shown at once); `filterQuery` /
 * `modalFilterQuery` what the list filters by, which follows after `debounce` ms of quiet (calling `onDebounced`), or
 * at once without one. `debounce` is read once, as the components always did.
 */
export function useSearchQuery(debounce: number, onDebounced: (query: string) => void) {
  const search = ref('')
  const modalSearch = ref('')
  const filterQuery = ref('')
  const modalFilterQuery = ref('')

  const { debounced: setFilterQuery } = useDebounce((v: string) => { filterQuery.value = v; onDebounced(v) }, debounce)
  const { debounced: setModalFilterQuery } = useDebounce((v: string) => { modalFilterQuery.value = v; onDebounced(v) }, debounce)

  function updateSearch(v: string) {
    search.value = v
    if (debounce > 0) setFilterQuery(v)
    else filterQuery.value = v
  }

  function updateModalSearch(v: string) {
    modalSearch.value = v
    if (debounce > 0) setModalFilterQuery(v)
    else modalFilterQuery.value = v
  }

  return { search, modalSearch, filterQuery, modalFilterQuery, updateSearch, updateModalSearch }
}
