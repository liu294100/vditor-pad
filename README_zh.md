# VditorPad

<p align="center"><img src="assets/icon.png" width="96" alt="VditorPad"></p>

以 [Vditor](https://b3log.org/vditor/) 为核心的本地 Markdown 桌面编辑器。编辑能力完全来自 Vditor（即时渲染 / 所见即所得 / 分屏），在此之上补齐了 **Typora** 式的极简写作体验和 **SoloMD** 式的多视图、多编码、多格式导出，并提供应用图标、任务栏图标与系统托盘。

- 技术栈：Electron 45 + Vditor 4（所有资源离线打包，不依赖 CDN）+ iconv-lite
- 平台：Windows 10+（x64）、macOS 11+（Apple Silicon / Intel）、Linux（AppImage / deb）
- 打包：参考 kiro-ip-guard —— 推送 `v*` 标签由 GitHub Actions 自动构建并发布 Release

## v1.1 新增

| 类别 | 内容 |
| --- | --- |
| Typora 式菜单 | 文件 / 编辑 / 段落 / 格式 / 视图 / 主题 / 工具 / 帮助 八个菜单；Ctrl+1~6 标题、Ctrl+0 段落、Ctrl+T 表格、Ctrl+U 下划线等 Typora 快捷键；上下文右键菜单（格式、表格行列、图片缩放对齐、AI、插入） |
| 统一命令表 | `src/renderer/commands.js` 中 186 条命令，菜单栏 / 右键菜单 / 命令面板 / 快捷键 / 快捷键一览全部由它生成 |
| 多标签 | 拖动排序、中键关闭、Ctrl+Tab、Alt+1~8、Ctrl+Shift+T 重新打开、移到新窗口、重启恢复 |
| Typora 补全 | 自定义 CSS 主题（`配置目录/themes`）、文件夹全文搜索、图片缩放 / 对齐、PicGo 图床、YAML 头、插入图片 |
| SoloMD 工具 | 导出 Word / 长图 PNG / MDZip / TextBundle（也能打开 .mdz / .textpack）；版本历史（自动快照 + 对比 + 恢复）；OpenCC 简繁转换、全半角标点、中英文空格；章节折叠；Minimap |
| 脑图 + 白板 | 整篇脑图视图（Ctrl+Alt+M）；Excalidraw 白板（`.excalidraw.svg`，双击再编辑） |
| 本地 AI | Ctrl+J 改写选中、续写、Ctrl+Shift+J 问当前文档；Ollama / LM Studio 自动检测，DeepSeek / 通义 / Kimi / 智谱 / OpenAI 等 BYOK，Key 加密保存 |
| 多语言 | 简体中文、繁體中文、English、日本語、한국어、Français、Deutsch、Español、Italiano、Português、Русский、Bahasa Melayu、ไทย；跟随系统或在 帮助 → 界面语言 切换 |

新增语言：复制 `src/main/locales/en.js` 为 `<代码>.js` 翻译后，在 `src/main/i18n.js` 的 `LANGS` 中登记即可；`npm run check` 会检查是否缺词条。

## 功能

| 来源 | 功能 |
| --- | --- |
| **Vditor（核心）** | 即时渲染（默认，Typora 风格）、所见即所得、分屏预览；KaTeX 公式、Mermaid、ECharts、脑图、流程图、Graphviz、五线谱、PlantUML、代码高亮（含行号）；内容主题 Light / Dark / WeChat / Ant Design；代码主题；表格编辑、任务列表、脚注、目录 `[toc]`、Callout、上下标、`==高亮==` |
| **Typora** | 文件树 + 大纲侧边栏（可拖动宽度）；`Ctrl+/` 源码模式切换；专注模式 F8；打字机模式 F9；可隐藏工具栏；粘贴/拖入图片自动保存到 `./assets`（或 `./${文件名}.assets`）并按相对路径显示；自动保存；未保存 `●` 标记；外部修改自动重载；`Ctrl+N` 新窗口 |
| **SoloMD** | 阅读模式；自动识别 UTF-8 / BOM / UTF-16 / GB18030(GBK)，保存时保留原编码和换行符，可一键转换；导出 HTML（自包含样式）、PDF（带书签）、复制为 HTML；命令面板 `Ctrl+Shift+P`；`Ctrl+P` 快速打开；查找替换（基于 CSS Highlight API，不破坏编辑器结构）；字数 / 字符 / 行数 / 阅读时长统计 |
| **桌面集成** | 应用 / 窗口 / 任务栏图标；系统托盘（显示、新建、打开、最近文件、关闭到托盘、开机启动）；单实例多窗口；`.md` 文件关联；拖文件到窗口或任务栏图标打开；Windows 跳转列表“新建文档”；macOS Dock 菜单与菜单栏模板图标；检查更新（GitHub Releases） |

## 常用快捷键

| 操作 | 快捷键 |
| --- | --- |
| 新建窗口 / 打开 / 打开文件夹 / 快速打开 | `Ctrl+N` / `Ctrl+O` / `Ctrl+Shift+O` / `Ctrl+P` |
| 保存 / 另存为 | `Ctrl+S` / `Ctrl+Shift+S` |
| 命令面板 | `Ctrl+Shift+P` |
| 查找 / 替换 | `Ctrl+F` / `Ctrl+H` |
| 即时渲染 / 所见即所得 / 分屏 | `Ctrl+Alt+8` / `Ctrl+Alt+7` / `Ctrl+Alt+9` |
| 源码模式切换 / 阅读模式 | `Ctrl+/` / `Ctrl+Shift+R` |
| 侧边栏 / 文件树 / 大纲 | `Ctrl+Shift+L` / `Ctrl+Shift+1` / `Ctrl+Shift+2` |
| 专注模式 / 打字机模式 / 全屏 | `F8` / `F9` / `F11` |
| 字号 + / − / 重置 | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` |

macOS 上把 `Ctrl` 换成 `⌘`。Vditor 自带的格式快捷键（`Ctrl+B/I/D/K/L/J/U/G/M` 等）同样可用。

## 下载与安装

在 [Releases](https://github.com/liu294100/vditor-pad/releases) 下载：

| 文件 | 说明 |
| --- | --- |
| `VditorPad-Windows-x64-setup-vX.Y.Z.exe` | Windows 安装版（开始菜单、桌面快捷方式、`.md` 文件关联） |
| `VditorPad-Windows-x64-onefile-vX.Y.Z.zip` | Windows 免安装版（单个 `VditorPad.exe` + 启动脚本 + 说明） |
| `VditorPad-macOS-arm64-vX.Y.Z.dmg` / `-x64-` | macOS 安装镜像（未公证，首次打开如提示“已损坏”，执行 `xattr -cr /Applications/VditorPad.app`） |
| `VditorPad-macOS-*-onefile-vX.Y.Z.zip` | macOS 应用压缩包 |
| `VditorPad-Linux-x86_64-vX.Y.Z.AppImage` / `.deb` | Linux |
| `SHA256SUMS` | 校验和 |

配置文件：Windows `%APPDATA%\VditorPad\settings.json`，macOS `~/Library/Application Support/VditorPad/settings.json`。

## 开发

```bash
npm ci            # 安装依赖（国内可先设置 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/）
npm start         # 运行
npm run check     # 静态检查：语法 / 版本号 / CHANGELOG / 资源文件
npm run smoke     # 端到端冒烟测试：自动验证三种模式、大纲、查找、阅读模式、导出，并截图到 tmp-smoke/
npm run icons     # 重新生成图标（需要 Python + Pillow）
```

### 目录结构

```
vditor-pad/
├── .github/workflows/   ci.yml（检查 + 冒烟） / release.yml（打标签自动发布）
├── assets/              运行时资源：窗口图标、托盘图标、语法示例
├── build/               打包资源：icon.ico / icon.icns / icon.png / md.ico（文件关联）
├── scripts/
│   ├── check.js  smoke.js  generate_icons.py
│   ├── windows/build.cmd  windows/package-release.ps1
│   ├── macos/build.sh     linux/build.sh
├── src/
│   ├── main/            主进程：main.js（窗口/托盘/协议/IPC） menu.js store.js fileio.js smoke.js
│   ├── preload/         preload.js（contextBridge 安全桥）
│   └── renderer/        index.html  app.js  style.css（Vditor 编辑器与界面）
├── release.bat          Windows 本地打包：release.bat [version]
├── release.sh           macOS 本地打包：./release.sh [version]
└── CHANGELOG.md         每个版本一个 “## vX.Y.Z” 小节，发布时作为 Release Notes
```

### 打包发布

与 kiro-ip-guard 相同的流程：

1. 修改 `package.json` 的 `version`，并在 `CHANGELOG.md` 新增 `## vX.Y.Z` 小节。
2. 提交后打标签并推送：`git tag vX.Y.Z && git push origin vX.Y.Z`。
3. GitHub Actions `Release` 工作流：
   - **validate**：校验标签与 `package.json` 版本一致；
   - **windows**：`npm ci` → 检查 → 冒烟测试 → `release.bat`（NSIS 安装版 + onefile ZIP）；
   - **macos**：`release.sh`（arm64 + x64 的 DMG 与 onefile ZIP）；
   - **linux**：AppImage + deb；
   - **publish**：汇总产物、生成 `SHA256SUMS`、从 CHANGELOG 提取说明并 `gh release create`。

本地打包：Windows 运行 `release.bat`，macOS 运行 `./release.sh`，产物在 `release/`。

### 实现要点

- **离线 Vditor**：主进程注册 `app://local/` 协议，`/vditor/*` 映射到 `node_modules/vditor`，`cdn` 指向它，Lute、i18n、KaTeX、Mermaid 等全部本地加载（Vditor 的同步 XHR 要求同源，所以不用 `file://`）。
- **本地图片**：`app://local/@fs/<绝对路径>` 读取磁盘文件，并把它设为 Lute 的 `linkBase`，相对路径图片能正常显示，保存的 Markdown 仍然是相对路径。
- **编码**：读取时按 BOM → 严格 UTF-8 → GB18030 依次识别，写入时用 iconv-lite 按原编码与换行符回写，并先写临时文件再替换，避免损坏。
- **安全**：`contextIsolation` + `sandbox`，渲染进程只能通过 `preload.js` 暴露的少量 API 访问文件。

## 致谢

- [Vditor](https://github.com/Vanessa219/vditor) / [Lute](https://github.com/88250/lute)：编辑器内核
- [Typora](https://typora.io/)：交互设计参考
- [SoloMD](https://github.com/zhitongblog/solomd)：多视图、编码、导出等功能参考

## License

MIT
