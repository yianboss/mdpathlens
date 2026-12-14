#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readFileSync } from 'node:fs'
import { check } from './check.mjs'

const help = `Usage: mdpathlens [options] [file or directory ...]

Check local links in Markdown. Paths are relative to the scan root.

  --root DIR          Repository root (default: current directory)
  --backlinks TARGET  List references to a local path or path#heading
  --json              Print a machine-readable report
  -h, --help          Show this help
  -v, --version       Show the version

Exit codes: 0 clean, 1 link issues, 2 usage or read error.`

// Keep each diagnostic on one line, even for filenames with control characters.
function clean(text) {
  return text.replace(
    /[\u0000-\u001f\u007f-\u009f]/g,
    (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0')
  )
}

function output(report) {
  const location = (row) => clean(row.file + ':' + row.line + ':' + row.column)
  if (report.backlinks) {
    for (const row of report.backlinks) console.log(location(row) + '  → ' + clean(row.url))
    const count = report.backlinks.length
    console.log(count + (count === 1 ? ' matching reference' : ' matching references'))
  }
  for (const row of report.issues) {
    const hint = row.hint ? '  Try ' + clean(row.hint) : ''
    console.log(location(row) + '  ' + row.code + '  ' + clean(row.url) + hint)
  }
  console.log(
    'Files: ' +
      report.files +
      '  Local links: ' +
      report.links +
      '  Issues: ' +
      report.issues.length
  )
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      root: { type: 'string' },
      backlinks: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' }
    }
  })
  if (values.help) return console.log(help)
  if (values.version) {
    const manifest = readFileSync(new URL('./package.json', import.meta.url), 'utf8')
    return console.log(JSON.parse(manifest).version)
  }

  const report = check({
    root: values.root,
    inputs: positionals.length ? positionals : ['.'],
    backlinks: values.backlinks
  })
  if (values.json) console.log(JSON.stringify(report, null, 2))
  else output(report)
  if (report.issues.length) process.exitCode = 1
}

try {
  main()
} catch (error) {
  console.error('mdpathlens: ' + clean(error.message))
  process.exitCode = 2
}
