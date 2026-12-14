# mdpathlens

[English](README.md) · [使用方法](#使用方法) · [检查范围](#检查范围) · [参与开发](CONTRIBUTING.md)

在重命名 Markdown 文件或章节之前，找出哪些页面引用了它。也可以扫描整个项目，检查本地链接、图片路径和标题锚点。检查过程完全离线，不会修改文件。

例如，`docs/setup.md` 里有一个标题 `# Install`，但 README 把链接写成了 `#instal`，还引用了一张已经删除的图片。运行下面的命令，可以同时看到指向安装文档的链接和整个项目中的问题。

```console
$ node mdpathlens.mjs --root ../my-project --backlinks docs/setup.md
README.md:3:1  → docs/setup.md#instal
1 matching reference
README.md:3:1  missing-anchor  docs/setup.md#instal  Try #install
README.md:4:1  missing-path  logo.svg
Files: 2  Local links: 2  Issues: 2
```

## 使用方法

准备好 Node.js 20 或更高版本和 npm。解压源码或克隆仓库，进入项目目录，安装依赖并检查项目自己的文档。

```sh
npm ci --ignore-scripts
node mdpathlens.mjs
```

要检查其他项目，用 `--root` 指向它的根目录。后面的文件名和目录名都以这个目录为起点。

```sh
# 只检查 README 和 docs 内写出的链接
node mdpathlens.mjs --root ../my-project README.md docs

# 查找指向指定章节的链接，包括同一页面内的跳转
node mdpathlens.mjs --root ../my-project --backlinks 'docs/setup.md#install'

# 导出 JSON 报告
node mdpathlens.mjs --root ../my-project --json > report.json
```

即使目标文件已经删除，`--backlinks` 也能找到原来指向它的链接。省略 `#章节` 就会列出指向该文件所有章节的链接。反向查询时仍会检查所选文件中的所有本地链接。

## 检查范围

- 扫描 `.md`、`.markdown`、`.mdown` 文件，扩展名不区分大小写。默认跳过 `.git`、`node_modules`、`vendor`、`dist`、`build` 和 `coverage`。可直接传入目录名来检查这些目录。
- 支持行内链接、图片和引用式链接。引用式链接标出使用位置。跳过代码示例、文档开头的 YAML 或 TOML 元数据、未使用的链接定义和外部网址。
- 相对路径从当前文档所在目录开始，`/` 从扫描根目录开始。忽略查询参数，支持百分号编码的空格、中文和文件名里的 `#`。
- 即使本机文件系统不区分大小写，也会核对路径的实际拼写。扫描时跳过符号链接，指向符号链接或越出根目录的路径会被标记。
- 通过 [github-slugger](https://github.com/Flet/github-slugger) 生成标题锚点。第二个 `# 安装` 对应 `#安装-1`。也识别 HTML 的 `id` 和 `<a name="…">`。
- 目录和非 Markdown 文件只检查是否存在。不会解析网站生成的路由、原始 HTML 链接或站点自定义的标题规则。未定义的引用如果被解析为普通文本，也会跳过。

## 如何读报告

`README.md:3:1` 表示 README 的第 3 行、第 1 列。`missing-path` 表示找不到路径，`case-mismatch` 表示路径大小写不符，`missing-anchor` 表示缺少对应锚点。`Try` 后面是可能的修正建议。

退出码 `0` 表示检查通过，`1` 表示链接存在问题，`2` 表示输入错误、没有找到 Markdown 文件或读取解析失败。JSON 字段和示例见[自动化说明](README.md#automation)。

运行 `npm test` 执行测试，运行 `npm run check` 检查项目文档。项目使用 [MIT 许可证](LICENSE)。
