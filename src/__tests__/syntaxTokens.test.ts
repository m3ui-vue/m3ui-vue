import { describe, expect, it } from 'vitest'
import { htmlToTokens, mergeTokens } from '../composables/syntaxTokens'

describe('htmlToTokens', () => {
  it('reads hljs spans, nested classes, entities and spans that cross lines', () => {
    const html = '<span class="hljs-keyword">const</span> a = <span class="hljs-string">&quot;x&lt;y&quot;</span>\n<span class="hljs-comment">/* one\ntwo */</span>'
    expect(htmlToTokens(html)).toEqual([
      [{ text: 'const', class: 'hljs-keyword' }, { text: ' a = ' }, { text: '"x<y"', class: 'hljs-string' }],
      [{ text: '/* one', class: 'hljs-comment' }],
      [{ text: 'two */', class: 'hljs-comment' }],
    ])
  })

  it('adds up nested classes and keeps inline styles (Shiki)', () => {
    const html = '<pre class="shiki"><code><span class="line"><span style="color:#F00">if</span><span class="token punctuation">(</span></span></code></pre>'
    expect(htmlToTokens(html)).toEqual([[{ text: 'if', class: 'line', style: 'color:#F00' }, { text: '(', class: 'line token punctuation' }]])
  })
})

describe('mergeTokens', () => {
  it('cuts tokens where the marks start and end', () => {
    const tokens = [{ text: 'let', class: 'k' }, { text: ' x = 1' }]
    const parts = [{ op: 'equal' as const, text: 'le' }, { op: 'add' as const, text: 't x' }, { op: 'equal' as const, text: ' = 1' }]
    expect(mergeTokens(tokens, parts)).toEqual([
      { text: 'le', class: 'k' },
      { text: 't', class: 'k', mark: 'add' },
      { text: ' x', mark: 'add' },
      { text: ' = 1' },
    ])
  })

  it('gives up when the tokens spell another text', () => {
    expect(mergeTokens([{ text: 'abc' }], [{ op: 'equal', text: 'abd' }])).toBeNull()
  })
})

describe('htmlToTokens with highlight.js', () => {
  it('splits real hljs output (a block comment over lines) into lines that spell the code', async () => {
    const { default: hljs } = await import('highlight.js/lib/common')
    const code = 'const a = "x" // hi\n/* one\n   two */\nlet b = 2'
    const lines = htmlToTokens(hljs.highlight(code, { language: 'javascript' }).value)
    expect(lines.map((l) => l.map((t) => t.text).join(''))).toEqual(code.split('\n'))
    expect(lines[1]!.every((t) => t.class === 'hljs-comment')).toBe(true)
    expect(lines[2]!.every((t) => t.class === 'hljs-comment')).toBe(true)
  })
})
