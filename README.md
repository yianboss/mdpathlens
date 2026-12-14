# mdpathlens

[简体中文](README.zh-CN.md) · [Quick start](#quick-start) · [Link rules](#link-rules) · [Contributing](CONTRIBUTING.md)

Find broken local links in Markdown and see which pages point to a file or heading before you rename it. Checks run offline and leave your files untouched.

Suppose `docs/setup.md` contains `# Install`, but the README links to `#instal` and an old logo. Ask for all links to the setup guide while checking the repository.

```console
$ node mdpathlens.mjs --root ../my-project --backlinks docs/setup.md
README.md:3:1  → docs/setup.md#instal
1 matching reference
README.md:3:1  missing-anchor  docs/setup.md#instal  Try #install
README.md:4:1  missing-path  logo.svg
Files: 2  Local links: 2  Issues: 2
```

## Quick start

Use Node.js 20 or newer and npm. From an extracted source archive or a checkout of this repository, run the following commands.

```sh
npm ci --ignore-scripts
node mdpathlens.mjs
```

To check another project, point `--root` at its top-level directory. Paths after the options are relative to that root.

```sh
# Check only links written in the README and the docs directory
node mdpathlens.mjs --root ../my-project README.md docs

# Find incoming links to one heading, including links within its own page
node mdpathlens.mjs --root ../my-project --backlinks 'docs/setup.md#install'

# Save JSON for a CI job
node mdpathlens.mjs --root ../my-project --json > report.json
```

`--backlinks` matches resolved paths even if the file has been deleted. Omit the fragment to match all links to that file. The check still reports every issue in the selected sources. A target outside the selected sources can supply headings without adding its outgoing links to the report.

## Link rules

- Scans `.md`, `.markdown` and `.mdown` files, including uppercase extensions. Directory scans skip `.git`, `node_modules`, `vendor`, `dist`, `build` and `coverage`. Pass a skipped directory explicitly to include it.
- Parses Markdown links, images and reference-style links at their **use sites**. Code samples, YAML/TOML front matter, unused definitions and remote URLs are skipped.
- Resolves relative paths from the source file. A leading `/` starts at the scan root. Use `/` for separators. A query string is ignored and percent escapes are decoded after splitting the path and fragment.
- Checks the spelling of each path component even on case-insensitive filesystems. A path outside the root or through a symlink produces a diagnostic. Directory discovery skips symlinks.
- Checks fragments on Markdown files using [github-slugger](https://github.com/Flet/github-slugger). A second `# Install` gets `#install-1`. Explicit HTML `id` attributes and `<a name="…">` anchors also count.

### Limits

Generated routes, raw HTML links and site-specific heading rules are outside the scan. The tool checks existence only for directories and non-Markdown files. An undefined reference that the Markdown parser treats as plain text is skipped. Very large projects use more memory because parsed documents stay cached for the duration of one scan.

## Automation

| Exit | Meaning |
| --- | --- |
| `0` | The scan finished with no issues. |
| `1` | At least one local link needs attention. |
| `2` | Invalid input, no Markdown files, or a read or parse failure. See stderr. |

With `--json`, stdout contains `files` and `links` counts and an `issues` array. Each issue includes a root-relative `file`, one-based `line` and `column`, the parsed `url`, a `code` and sometimes a `hint`. A backlink query adds a `backlinks` array. Input and read errors go to stderr.

```json
{
  "files": 1,
  "links": 1,
  "issues": [
    {
      "file": "README.md",
      "line": 1,
      "column": 1,
      "url": "old.md",
      "code": "missing-path"
    }
  ]
}
```

## Development

Run `npm test` for the test suite and `npm run check` for this repository's documentation. See the [contribution guide](CONTRIBUTING.md) for a small example of a useful regression test.

Released under the [MIT License](LICENSE).
