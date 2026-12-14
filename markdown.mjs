import GithubSlugger from 'github-slugger'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { frontmatterFromMarkdown } from 'mdast-util-frontmatter'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { toString } from 'mdast-util-to-string'
import { frontmatter } from 'micromark-extension-frontmatter'
import { gfm } from 'micromark-extension-gfm'
import { parseFragment } from 'parse5'
import { visit } from 'unist-util-visit'

const syntax = {
  extensions: [frontmatter(['yaml', 'toml']), gfm()],
  mdastExtensions: [frontmatterFromMarkdown(['yaml', 'toml']), gfmFromMarkdown()]
}

function addExplicitAnchors(html, anchors) {
  if (!/\b(?:name|id)\s*=/i.test(html)) return
  const pending = [parseFragment(html)]
  while (pending.length) {
    const element = pending.pop()
    for (const { name, value } of element.attrs ?? []) {
      if (name === 'id' || (name === 'name' && element.tagName === 'a')) {
        anchors.add(value)
      }
    }
    for (const child of element.childNodes ?? []) pending.push(child)
  }
}

// Retain locations of references, even when the URL is defined elsewhere.
export function parseDocument(text) {
  const tree = fromMarkdown(text, syntax)
  const definitions = new Map()
  visit(tree, 'definition', (node) => {
    if (!definitions.has(node.identifier)) definitions.set(node.identifier, node.url)
  })

  const slugger = new GithubSlugger()
  const anchors = new Set()
  const links = []
  visit(tree, (node) => {
    if (node.type === 'heading') {
      const label = toString(node, { includeHtml: false, includeImageAlt: false })
      anchors.add(slugger.slug(label))
    } else if (node.type === 'html') {
      addExplicitAnchors(node.value, anchors)
    } else if (['link', 'image', 'linkReference', 'imageReference'].includes(node.type)) {
      const url = node.url ?? definitions.get(node.identifier)
      if (url === undefined || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url)) return
      const { line, column } = node.position.start
      links.push({ line, column, url })
    }
  })
  return { anchors, links }
}
