# Contributing to mdpathlens

A small example helps when reporting a link that should pass or fail. Include the Node.js version, operating system, command, file names, relevant Markdown, expected result and actual result. Replace any private paths, tokens and repository names with examples.

## Run locally

Use Node.js 20 or newer. Install from the lockfile and run both checks.

```sh
npm ci --ignore-scripts
npm test
npm run check
```

## Add a regression test

The [test suite](check.test.mjs) builds tiny, disposable directories. For example, this test checks a link whose filename contains a literal hash.

```js
test('distinguishes a hash in a filename from a heading', t => {
  const root = fixture(t, {
    'index.md': '[plan](issue%2342.md#details)',
    'issue#42.md': '# Details'
  })
  assert.deepEqual(check({ root }), { files: 2, links: 1, issues: [] })
})
```

Put Markdown syntax and heading changes in [markdown.mjs](markdown.mjs), path and reporting rules in [check.mjs](check.mjs), and command-line behavior in [mdpathlens.mjs](mdpathlens.mjs). Keep scans read-only and offline. If a command or rule changes, update the [English](README.md) and [Chinese](README.zh-CN.md) guides together.

Please describe the bug or use case and how you tested the change in your pull request.
