import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { parseDocument } from './markdown.mjs'

const markdown = /\.(?:md|markdown|mdown)$/i
const ignored = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'coverage'])
const posix = path.posix
const nfc = (value) => value.normalize('NFC')
const outside = (file) => file === '..' || file.startsWith('../') || posix.isAbsolute(file)

// Split delimiters before decoding so a file can contain a literal "#" or "?".
function resolveLink(source, url) {
  const hash = url.indexOf('#')
  const beforeHash = hash < 0 ? url : url.slice(0, hash)
  const rawPath = beforeHash.split('?')[0]
  let pathname, fragment
  try {
    pathname = decodeURIComponent(rawPath)
    fragment = hash < 0 ? '' : decodeURIComponent(url.slice(hash + 1))
  } catch {
    return { code: 'invalid-url' }
  }
  if (/[\0\\]/.test(pathname) || (process.platform === 'win32' && pathname.includes(':'))) {
    return { code: 'invalid-url' }
  }

  const base = rawPath.startsWith('/') ? '.' : posix.dirname(source)
  const target = pathname
    ? posix.join(base, pathname.replace(/^\/+/, '')).replace(/\/$/, '')
    : source
  if (outside(target)) return { code: 'outside-root' }
  return { target: nfc(target), fragment, directory: pathname.endsWith('/') }
}

// Use actual directory entries, including their spelling, on case-insensitive disks.
function repository(directory) {
  const root = realpathSync(directory)
  if (!statSync(root).isDirectory()) throw new Error('Root must be a directory')
  const listings = new Map()
  const documents = new Map()

  function entries(dir) {
    if (!listings.has(dir)) {
      const listing = new Map()
      for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const name = nfc(entry.name)
        if (listing.has(name)) throw new Error('Ambiguous Unicode filenames in ' + dir)
        listing.set(name, entry)
      }
      listings.set(dir, listing)
    }
    return listings.get(dir)
  }

  function lookup(file) {
    if (file === '.') return { directory: true, actual: '.' }
    let actual = '.'
    const parts = file.split('/')
    for (const [index, part] of parts.entries()) {
      const listing = entries(actual)
      const entry = listing.get(part)
      if (!entry) {
        const alt = [...listing.keys()].find((key) => key.toLowerCase() === part.toLowerCase())
        if (!alt) return { code: 'missing-path' }
        const hint = [...parts.slice(0, index), alt, ...parts.slice(index + 1)].join('/')
        return { code: 'case-mismatch', hint }
      }
      if (entry.isSymbolicLink()) return { code: 'symlink' }
      actual = posix.join(actual, entry.name)
      if (index === parts.length - 1) {
        if (entry.isFile() || entry.isDirectory()) return { directory: entry.isDirectory(), actual }
        return { code: 'special-file' }
      }
      if (!entry.isDirectory()) return { code: 'not-directory' }
    }
  }

  function collect(inputs) {
    const files = new Set()
    const visited = new Set()
    function walk(actual) {
      if (visited.has(actual)) return
      visited.add(actual)
      for (const entry of entries(actual).values()) {
        const next = posix.join(actual, entry.name)
        if (entry.isDirectory() && !ignored.has(entry.name)) walk(next)
        if (entry.isFile() && markdown.test(entry.name)) files.add(nfc(next))
      }
    }
    for (const input of inputs) {
      const candidate = path.relative(root, path.resolve(root, input))
      const file = nfc(candidate.split(path.sep).join('/') || '.')
      if (outside(file) || path.isAbsolute(candidate))
        throw new Error('Input outside root: ' + input)
      const result = lookup(file)
      if (result.code) throw new Error(input + ': ' + result.code)
      if (result.directory) walk(result.actual)
      else if (markdown.test(file)) files.add(file)
      else throw new Error('Expected Markdown file or directory: ' + input)
    }
    if (!files.size) throw new Error('No Markdown files found')
    return [...files].sort()
  }

  function document(actual) {
    if (!documents.has(actual)) {
      documents.set(actual, parseDocument(readFileSync(path.join(root, actual), 'utf8')))
    }
    return documents.get(actual)
  }

  function validate({ target, fragment, directory, code }) {
    if (code) return { code }
    const result = lookup(target)
    if (result.code) return result
    if (directory && !result.directory) return { code: 'not-directory' }
    if (fragment && !result.directory && markdown.test(target)) {
      const { anchors } = document(result.actual)
      if (!anchors.has(fragment)) {
        const hint = closestHeading(fragment, anchors)
        return hint ? { code: 'missing-anchor', hint: '#' + hint } : { code: 'missing-anchor' }
      }
    }
  }

  return { collect, lookup, document, validate }
}

// Limit edit-distance work for long fragments and generated headings.
function closestHeading(fragment, anchors) {
  if (fragment.length > 100) return
  const a = fragment.toLowerCase()
  let best
  let limit = Math.min(3, Math.ceil(a.length / 3))
  for (const anchor of anchors) {
    const b = anchor.toLowerCase()
    if (!b || Math.abs(a.length - b.length) > limit) continue
    let row = Array.from({ length: b.length + 1 }, (_, i) => i)
    for (let i = 1; i <= a.length; i++) {
      const next = [i]
      for (let j = 1; j <= b.length; j++) {
        const edit = a[i - 1] === b[j - 1] ? 0 : 1
        next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + edit))
      }
      row = next
    }
    if (row[b.length] <= limit) {
      best = anchor
      limit = row[b.length] - 1
      if (limit < 0) break
    }
  }
  return best
}

export function check({ root = '.', inputs = ['.'], backlinks } = {}) {
  const repo = repository(root)
  const files = repo.collect(inputs)
  const report = { files: files.length, links: 0, issues: [] }
  let wanted
  if (backlinks !== undefined) {
    wanted = resolveLink('.', backlinks)
    if (
      !backlinks ||
      backlinks.startsWith('#') ||
      /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(backlinks) ||
      wanted.code
    )
      throw new Error('Expected a local path for --backlinks')
    report.backlinks = []
  }

  for (const file of files) {
    const { links } = repo.document(repo.lookup(file).actual)
    report.links += links.length
    for (const link of links) {
      const resolved = resolveLink(file, link.url)
      if (
        wanted &&
        wanted.target === resolved.target &&
        (!wanted.fragment || wanted.fragment === resolved.fragment)
      ) {
        report.backlinks.push({ file, ...link })
      }
      const issue = repo.validate(resolved)
      if (issue) report.issues.push({ file, ...link, ...issue })
    }
  }
  return report
}
