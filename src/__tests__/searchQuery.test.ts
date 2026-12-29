import { describe, expect, it } from 'vitest'
import {
  filterBySearchQuery, matchSearchQuery, parseSearchQuery, queryContextAt, queryDateRange, searchQueryToFilter,
  searchQueryToFilterFields, stringifySearchQuery, type SearchQueryField,
} from '../composables/searchQuery'
import { filterRows } from '../composables/filterBuilder'

const fields: SearchQueryField[] = [
  { key: 'status', label: 'Status', options: ['open', 'closed', { value: 'in review' }], multiple: false },
  { key: 'author', aliases: ['from'] },
  { key: 'label', type: 'enum', options: ['bug', 'docs', 'ui'] },
  { key: 'comments', type: 'number' },
  { key: 'created', type: 'date' },
  { key: 'draft', type: 'boolean', negatable: false },
]
const parse = (s: string) => parseSearchQuery(s, fields)
const only = (s: string) => parse(s).filters[0]!

describe('parseSearchQuery', () => {
  it('reads words, phrases, filters and exclusions with their places', () => {
    const text = 'crash status:open -label:bug,docs "exact words" -old created:>2026-01-01'
    const q = parse(text)
    expect(q.valid).toBe(true)
    expect(q.items.map((x) => text.slice(x.start, x.end))).toEqual(['crash', 'status:open', '-label:bug,docs', '"exact words"', '-old', 'created:>2026-01-01'])
    expect(q.terms).toMatchObject([{ text: 'crash', negated: false }, { text: 'exact words', quoted: true }, { text: 'old', negated: true }])
    expect(q.filters[1]).toMatchObject({ field: 'label', negated: true, operator: ':', values: [{ text: 'bug' }, { text: 'docs' }] })
    expect(q.filters[2]).toMatchObject({ operator: '>', values: [{ text: '2026-01-01', valid: true }] })
  })

  it('types values and resolves aliases and case', () => {
    expect(only('comments:>=5').values[0]!.value).toBe(5)
    expect(only('draft:Yes').values[0]!.value).toBe(true)
    expect(only('FROM:ana').field).toBe('author')
  })

  it('reads quoted values, escapes and unclosed quotes', () => {
    expect(only('author:"Ana López"').values[0]).toMatchObject({ text: 'Ana López', quoted: true, start: 7, end: 18 })
    expect(only('author:"say \\"hi\\"",bo').values.map((v) => v.text)).toEqual(['say "hi"', 'bo'])
    expect(only('author:"Ana Ló').values[0]).toMatchObject({ text: 'Ana Ló', end: 14 })
  })

  it('reads ranges, open ones too', () => {
    expect(only('comments:5..10')).toMatchObject({ operator: '..', values: [{ value: 5, start: 9, end: 10 }, { value: 10, start: 12, end: 14 }] })
    expect(only('comments:..10').error).toBeUndefined()
    expect(only('comments:..').error).toBe('empty')
    // Not a range for a field that doesn't compare
    expect(only('author:a..b')).toMatchObject({ operator: ':', values: [{ text: 'a..b' }] })
  })

  it('says what is wrong, without throwing anything away', () => {
    expect(only('nope:x').error).toBe('field')
    expect(only('status:opne').error).toBe('value')
    expect(only('status:').error).toBe('empty')
    expect(only('status:open,closed').error).toBe('multiple')
    expect(only('author:>5').error).toBe('operator')
    expect(only('-draft:true').error).toBe('negation')
    expect(only('comments:many').error).toBe('value')
    expect(only('created:2026-02-30').error).toBe('value')
    expect(parse('status:opne').valid).toBe(false)
  })

  it('leaves URLs, times and lone dashes as text', () => {
    expect(parse('https://m3ui.dev 12:30 - a').terms.map((t) => t.text)).toEqual(['https://m3ui.dev', '12:30', '-', 'a'])
    expect(parse('').items).toEqual([])
    expect(parse('   ').items).toEqual([])
  })

  it('works without fields: every name:value is a filter', () => {
    expect(parseSearchQuery('any:thing n:1..5 x:')).toMatchObject({ valid: false, filters: [{ field: 'any' }, { operator: '..' }, { error: 'empty' }] })
  })

  it('takes a very long query', () => {
    expect(parse('status:open '.repeat(5000)).filters).toHaveLength(5000)
  })
})

describe('stringifySearchQuery', () => {
  it.each(['crash status:open -label:bug,docs "exact words" -old created:>2026-01-01', 'comments:5..10 comments:..3', 'author:"Ana López",bo label:*', 'author:"*" author:"say \\"hi\\""'])(
    'writes %s back as it was', (text) => {
      expect(stringifySearchQuery(parse(text).items)).toBe(text)
    })

  it('quotes what would read back as something else', () => {
    const text = stringifySearchQuery([{ field: 'author', values: ['Ana López', '>x'], negated: true }, 'plain', '-dash', 'a:b', { field: 'comments', operator: '>=', values: [3] }])
    expect(text).toBe('-author:"Ana López",">x" plain "-dash" "a:b" comments:>=3')
    expect(parse(text).terms.map((t) => [t.text, t.negated])).toEqual([['plain', false], ['-dash', false], ['a:b', false]])
  })
})

describe('queryDateRange', () => {
  const now = new Date(2026, 2, 31)
  it.each([
    ['2026-02', '2026-02-01', '2026-02-28'], ['2024-02', '2024-02-01', '2024-02-29'], ['2026', '2026-01-01', '2026-12-31'],
    ['today', '2026-03-31', '2026-03-31'], ['yesterday', '2026-03-30', '2026-03-30'], ['-7d', '2026-03-24', '2026-03-24'],
    // February has no 31st
    ['-1m', '2026-02-28', '2026-02-28'], ['+2w', '2026-04-14', '2026-04-14'], ['-1y', '2025-03-31', '2025-03-31'],
  ])('%s', (text, from, to) => expect(queryDateRange(text, now)).toEqual([from, to]))
  it('refuses what is not a date', () => {
    for (const s of ['', '2026-13', '2026-1-1', 'soon', '7d']) expect(queryDateRange(s, now)).toBeNull()
  })
})

const issues = [
  { id: 1, title: 'Crash on save', status: 'open', author: 'Ana López', label: ['bug'], comments: 12, created: '2026-03-10', draft: false },
  { id: 2, title: 'Dark mode docs', status: 'closed', author: 'Bo', label: ['docs', 'ui'], comments: 0, created: new Date(2026, 0, 31, 22), draft: true },
  { id: 3, title: 'Save button color', status: 'open', author: 'Caro', label: [], comments: 5, created: '2025-12-01', draft: false },
]
const ids = (q: string) => filterBySearchQuery(issues, q, fields, { now: new Date(2026, 2, 12) }).map((x) => x.id)

describe('matchSearchQuery', () => {
  it.each<[string, number[]]>([
    ['', [1, 2, 3]],
    ['save', [1, 3]],
    ['"save button"', [3]],
    ['-save', [2]],
    ['status:open -label:bug', [3]],
    ['label:bug,docs', [1, 2]],
    ['author:lopez', [1]],
    ['author:=ana', []],
    ['author:="ana lopez"', [1]],
    ['label:*', [1, 2]],
    ['-label:*', [3]],
    ['comments:0', [2]],
    ['comments:>4', [1, 3]],
    ['-comments:>5', [2, 3]],
    ['comments:5..12', [1, 3]],
    ['comments:..5', [2, 3]],
    ['created:2026-01', [2]],
    ['created:>2026-01', [1]],
    ['created:<2026', [3]],
    ['created:>=-7d', [1]],
    ['created:2025-12-01..2026-01', [2, 3]],
    ['draft:true', [2]],
    ['draft:no', [1, 3]],
    // What can't be read doesn't hide anything
    ['nope:x', [1, 2, 3]],
    ['status:', [1, 2, 3]],
    ['status:opne', [1, 2, 3]],
    ['label:docs,nope', [2]],
  ])('%s', (q, want) => expect(ids(q)).toEqual(want))

  it('looks for words where told', () => {
    expect(matchSearchQuery(issues[0], 'ana', fields, { text: ['title'] })).toBe(false)
    expect(matchSearchQuery(issues[0], 'yes', fields, { text: () => 'YES' })).toBe(true)
  })

  it('reads dotted paths and accessors', () => {
    const f: SearchQueryField[] = [{ key: 'user.name' }, { key: 'len', type: 'number', accessor: (x: { s: string }) => x.s.length }]
    expect(matchSearchQuery({ user: { name: 'Ana' }, s: 'abc' }, 'user.name:ana len:3', f)).toBe(true)
  })
})

describe('searchQueryToFilter', () => {
  const now = new Date(2026, 2, 12)
  // The same rows either way: MFilterBuilder's own evaluation agrees with ours
  it.each(['status:open', '-status:open', 'label:bug,docs', '-label:bug', 'author:ana,bo', '-author:ana,bo', 'label:*', '-label:*',
    'comments:0,5', '-comments:0,5', 'comments:>4', '-comments:>5', 'comments:5..12', '-comments:1..5', 'created:2026-01', '-created:2026-01',
    'created:>2026-01', 'created:>=-7d', '-created:<2026', 'draft:true', 'draft:false status:open', 'status:opne nope:x'])('%s', (q) => {
    const filter = searchQueryToFilter(q, fields, { now })
    expect(filterRows(issues, filter, searchQueryToFilterFields(fields)).map((x) => x.id)).toEqual(ids(q))
  })

  it('puts the words on a field when told which', () => {
    expect(searchQueryToFilter('save', fields).rules).toEqual([])
    expect(searchQueryToFilter('-save', fields, { textField: 'title' }).rules).toMatchObject([{ field: 'title', operator: 'notContains', value: 'save' }])
  })
})

describe('queryContextAt', () => {
  /** The caret is the | */
  const at = (s: string) => queryContextAt(s.replace('|', ''), s.indexOf('|'), fields)
  it('knows a field name from a value', () => {
    expect(at('|')).toMatchObject({ part: 'field', start: 0, end: 0, typed: '' })
    expect(at('foo st|a')).toMatchObject({ part: 'field', start: 4, end: 7, typed: 'st' })
    expect(at('-la|')).toMatchObject({ part: 'field', start: 1, typed: 'la', negated: true })
    expect(at('-|')).toMatchObject({ part: 'field', start: 1, end: 1, negated: true })
    // Changing a name that already has its colon replaces the colon too
    expect(at('sta|tus:open')).toMatchObject({ part: 'field', start: 0, end: 7 })
    expect(at('status:|')).toMatchObject({ part: 'value', start: 7, end: 7, typed: '' })
    expect(at('label:bug,do|')).toMatchObject({ part: 'value', start: 10, end: 12, typed: 'do' })
    expect(at('label:bug,|')).toMatchObject({ part: 'value', start: 10, end: 10, typed: '' })
    expect(at('created:>|')).toMatchObject({ part: 'value', operator: '>', start: 9 })
    expect(at('author:"Ana L|"')).toMatchObject({ part: 'value', start: 7, end: 14, typed: 'Ana L' })
  })
  it('has nothing to say in a phrase, an unknown field or past a closed quote', () => {
    expect(at('"some wo|rds"')).toBeNull()
    expect(at('nope:x|')).toBeNull()
    expect(at('author:"Ana"|')).toBeNull()
  })
})
