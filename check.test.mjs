import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { check } from './check.mjs'

function fixture(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'mdpathlens-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const [name, text] of Object.entries(files)) {
    const file = join(root, name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  return root
}

function run(...args) {
  const cli = fileURLToPath(new URL('./mdpathlens.mjs', import.meta.url))
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
}

test('resolves paths from each source and from the root, including assets', (t) => {
  const root = fixture(t, {
    'README.md': '[go](docs/start.md?q=1#intro) [folder](docs/)',
    'docs/start.md': '# Intro\n[home](../README.md) ![badge](/assets/badge.svg#mark)',
    'assets/badge.svg': '<svg/>'
  })
  assert.deepEqual(check({ root }), { files: 2, links: 4, issues: [] })
})

test('checks headings outside the selected source set without scanning their links', (t) => {
  const root = fixture(t, {
    'README.md': '[x](docs/a.md#start) [y](docs/a.md#strt)',
    'docs/a.md': 'Start\n=====\n[bad](not-there)'
  })
  const result = check({ root, inputs: ['README.md', 'README.md'] })
  assert.equal(result.files, 1)
  assert.equal(result.links, 2)
  assert.deepEqual(result.issues, [
    {
      file: 'README.md',
      line: 1,
      column: 22,
      url: 'docs/a.md#strt',
      code: 'missing-anchor',
      hint: '#start'
    }
  ])
})

test('matches repeated headings, inline formatting and explicit anchors', (t) => {
  const root = fixture(t, {
    'a.md': [
      '# Try **this**!',
      '# Try this',
      '## `node` CLI',
      '<a name="legacy"></a>',
      '',
      '<span id="custom"></span>',
      '',
      '[1](#try-this) [2](#try-this-1) [3](#node-cli) [4](#legacy) [5](#custom)'
    ].join('\n')
  })
  assert.deepEqual(check({ root }), { files: 1, links: 5, issues: [] })
})

test('decodes URL components independently, including Unicode and literal hashes', (t) => {
  const root = fixture(t, {
    'intro.md': '[1](%23%20notes.md#%E5%AE%89%E8%A3%85) [2](<#安装>)\n\n# 安装',
    '# notes.md': '# 安装'
  })
  assert.deepEqual(check({ root }), { files: 2, links: 2, issues: [] })
})

test('ignores code samples, YAML metadata and remote destinations', (t) => {
  const root = fixture(t, {
    'a.md': [
      '---',
      'info: [bad](a)',
      '---',
      '`[bad](b)`',
      '',
      '~~~md',
      '[bad](c)',
      '~~~',
      '',
      '    [bad](d)',
      '',
      '[url](https://example.org) [asset](//example.org/pic) <hi@example.org>',
      '[mail](mailto:hello@example.org) [tel](tel:123) ![img](data:image/png,abc)'
    ].join('\n')
  })
  assert.deepEqual(check({ root }), { files: 1, links: 0, issues: [] })
})

test('reports each reference at its use and honors the first definition', (t) => {
  const root = fixture(t, {
    'a.md': [
      '[Guide][docs]',
      '![DOCS][]',
      '[docs]',
      '',
      '[DOCS]: gone.md',
      '[docs]: a.md',
      '[unused]: other'
    ].join('\n')
  })
  const report = check({ root })
  assert.equal(report.links, 3)
  assert.deepEqual(
    report.issues.map((i) => [i.line, i.url]),
    [
      [1, 'gone.md'],
      [2, 'gone.md'],
      [3, 'gone.md']
    ]
  )
})

test('handles parentheses, titles and Markdown in tables', (t) => {
  const root = fixture(t, {
    'a.md': '| Jump |\n| --- |\n| [file](a(b).txt "my file") |\n| [bad](empty) |',
    'a(b).txt': ''
  })
  const result = check({ root })
  assert.equal(result.links, 2)
  assert.equal(result.issues.length, 1)
  assert.equal(result.issues[0].line, 4)
})

test('flags mismatched case even on a case-insensitive filesystem', (t) => {
  const root = fixture(t, { 'README.md': '[case](docs/Guide.md)', 'Docs/Guide.md': '' })
  const [issue] = check({ root }).issues
  assert.equal(issue.code, 'case-mismatch')
  assert.equal(issue.hint, 'Docs/Guide.md')
})

test('distinguishes traversal, malformed encoding, file and directory failures', (t) => {
  const root = fixture(t, {
    'a.md': [
      '[up](%2e%2e/out)',
      '[bad](a.md#%ZZ)',
      '[nul](%00)',
      '[bad](no.md)',
      '[dir](a.md/)',
      '[dir](a.md/f)',
      '[up](/../x)',
      '[slash](a%5Cb)'
    ].join('\n')
  })
  assert.deepEqual(
    check({ root }).issues.map((i) => i.code),
    [
      'outside-root',
      'invalid-url',
      'invalid-url',
      'missing-path',
      'not-directory',
      'not-directory',
      'outside-root',
      'invalid-url'
    ]
  )
  assert.throws(() => check({ root, inputs: ['..'] }), /outside root/)
})

test('does not follow symlinks during discovery or link checks', (t) => {
  const dest = fixture(t, { 'guide.md': '# Guide' })
  const root = fixture(t, { 'a.md': '[x](external/guide.md#guide)' })
  symlinkSync(dest, join(root, 'external'), process.platform === 'win32' ? 'junction' : 'dir')
  const report = check({ root })
  assert.equal(report.files, 1)
  assert.equal(report.issues[0].code, 'symlink')
  assert.throws(() => check({ root, inputs: ['external/guide.md'] }), /symlink/)
})

test('ignores generated trees and still scans .github and uppercase extensions', (t) => {
  const root = fixture(t, {
    '.github/RULES.MD': '',
    'build/a.md': '[](#bad)',
    'node_modules/test.md': '[](#bad)',
    'vendor/pkg/test.md': '',
    '.git/refs/a.md': ''
  })
  assert.deepEqual(check({ root }), { files: 1, links: 0, issues: [] })
  assert.equal(check({ root, inputs: ['build'] }).issues.length, 1)
})

test('backlinks include self-references, normalized paths, and missing targets', (t) => {
  const root = fixture(t, {
    'index.md': '[go](d/a.md#one) [go](./d/a.md?query=2) [old](deleted.md)',
    'd/a.md': '# One\n[up](#one)'
  })
  assert.deepEqual(
    check({ root, backlinks: 'd/a.md#one' }).backlinks.map((r) => r.file),
    ['d/a.md', 'index.md']
  )
  assert.equal(check({ root, backlinks: '/d/a.md' }).backlinks.length, 3)
  assert.equal(check({ root, backlinks: 'deleted.md' }).backlinks.length, 1)
  assert.throws(() => check({ root, backlinks: 'https://example.org' }), /local path/)
})

test('CLI returns reproducible JSON and a failure status for link issues', (t) => {
  const root = fixture(t, { 'a.md': '[x](lost.md)' })
  const result = run('--root', root, '--json', '--backlinks', 'lost.md')
  assert.equal(result.status, 1)
  assert.equal(result.stderr, '')
  assert.deepEqual(JSON.parse(result.stdout), check({ root, backlinks: 'lost.md' }))
  assert.match(run('--root', root).stdout, /a\.md:1:1  missing-path  lost.md/)
})

test('CLI distinguishes passing checks, bad input and empty scans', (t) => {
  const root = fixture(t, { 'ok.md': '[x](ok.md)' })
  assert.equal(run('--root', root, 'ok.md').status, 0)
  assert.equal(run('--root', root, 'missing.md').status, 2)
  assert.equal(run('--root', fixture(t, {})).status, 2)
  assert.equal(run('--wrong').status, 2)
  assert.equal(run('--help').status, 0)
})
