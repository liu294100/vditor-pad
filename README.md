# VditorPad

<p align="center"><img src="assets/icon.png" width="96" alt="VditorPad"></p>

A local-first desktop Markdown editor built around [Vditor](https://b3log.org/vditor/). Editing comes entirely from Vditor (Instant Rendering / WYSIWYG / Split View); on top of it VditorPad adds a **Typora**-style distraction-free workflow and **SoloMD**-style reading view, encodings and exports, plus an app icon, taskbar icon and system tray.

中文文档见 [README_zh.md](README_zh.md).

## Features

- **Vditor core**: Instant Rendering (default, Typora-like), WYSIWYG, Split View; KaTeX, Mermaid, ECharts, mind maps, flowcharts, Graphviz, ABC, PlantUML, syntax highlighting; content themes and code themes; fully offline (no CDN).
- **Typora-style**: file tree + outline sidebar, `Ctrl+/` source toggle, Focus mode (F8), Typewriter mode (F9), hideable toolbar, pasted/dropped images saved to `./assets` with relative links, auto save, dirty marker, external-change reload.
- **SoloMD-style**: reading view, auto-detect UTF-8 / BOM / UTF-16 / GB18030 and preserve encoding + line endings, export HTML / PDF (with bookmarks), copy as HTML, command palette (`Ctrl+Shift+P`), quick open (`Ctrl+P`), find & replace, word statistics.
- **Desktop integration**: app/window/taskbar icon, system tray (show, new, open, recent, close-to-tray, launch at login), single instance with multiple windows, `.md` file association, Windows jump list, macOS dock menu, update check via GitHub Releases.

## Downloads

Grab installers from [Releases](https://github.com/liu294100/vditor-pad/releases): Windows setup `.exe` and portable onefile `.zip`, macOS arm64/x64 `.dmg` and `.zip` (not notarized — run `xattr -cr /Applications/VditorPad.app` if macOS reports it as damaged), Linux `.AppImage` / `.deb`, and `SHA256SUMS`.

## Development

```bash
npm ci
npm start
npm run check   # syntax / version / changelog / resources
npm run smoke   # end-to-end smoke test with screenshots in tmp-smoke/
npm run icons   # regenerate icons (Python + Pillow)
```

## Release

Same flow as kiro-ip-guard: bump `version` in `package.json`, add a `## vX.Y.Z` section to `CHANGELOG.md`, then push a tag `vX.Y.Z`. The `Release` workflow validates the version, builds Windows (NSIS + onefile ZIP), macOS (arm64 + x64 DMG/ZIP) and Linux (AppImage/deb), generates `SHA256SUMS` and publishes the GitHub Release with notes from the changelog. Locally use `release.bat` (Windows) or `./release.sh` (macOS); outputs go to `release/`.

## License

MIT. Built on [Vditor](https://github.com/Vanessa219/vditor) / [Lute](https://github.com/88250/lute); inspired by [Typora](https://typora.io/) and [SoloMD](https://github.com/zhitongblog/solomd).
