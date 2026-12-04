import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { collapsibleCloseLine } from './wikiBlocks'
import { remarkWikiBlocks } from './wikiMarkdownBlocks'

const render = (markdown: string) =>
  renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm, remarkWikiBlocks] }, markdown))

describe('Wiki Markdown blocks in read-only views', () => {
  it('renders GitHub alert callouts as typed asides without the marker', () => {
    const html = render('> [!WARNING]\n> Never sync recordings.')
    assert.match(html, /<aside class="wiki-callout" data-callout="warning">/)
    assert.match(html, /Never sync recordings\./)
    assert.doesNotMatch(html, /\[!WARNING\]/)
    assert.match(render('> An ordinary quote'), /<blockquote>/)
  })

  it('renders +++ sections as details with their title, leaving an unclosed marker as text', () => {
    const html = render('Intro\n\n+++ Why local-first\n\nHidden body.\n\n- Item\n\n+++\n\nAfter')
    assert.match(html, /<details class="wiki-collapsible">\s*<summary>Why local-first<\/summary>/)
    assert.match(html, /Hidden body\.[\s\S]*<li>Item<\/li>[\s\S]*<\/details>[\s\S]*After/)
    assert.match(render('+++ Unclosed\n\nBody'), /<p>\+\+\+ Unclosed<\/p>/)
  })

  it('matches nested sections and ignores +++ lines inside code fences', () => {
    const nested = '+++ A\n\n+++ B\n\ninner\n\n+++\n\nouter\n\n+++\n\nafter'.split('\n')
    assert.equal(nested[collapsibleCloseLine(nested)], '+++')
    assert.equal(collapsibleCloseLine(nested), nested.lastIndexOf('+++'))
    const fenced = '+++ Diff\n\n```diff\n+++ b/x\n+++\n```\n\nmore\n\n+++\n\ntail'.split('\n')
    assert.equal(fenced.slice(0, collapsibleCloseLine(fenced)).join('\n').includes('more'), true)
    assert.equal(collapsibleCloseLine(['+++ Open', 'body']), -1)
    const html = render('+++ A\n\n+++ B\n\ninner\n\n+++\n\nouter\n\n+++\n\nafter')
    assert.match(
      html,
      /<details[^>]*>\s*<summary>A<\/summary>[\s\S]*<details[^>]*>\s*<summary>B<\/summary>[\s\S]*inner[\s\S]*<\/details>[\s\S]*outer[\s\S]*<\/details>[\s\S]*after/
    )
  })
})
