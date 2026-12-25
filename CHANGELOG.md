# Changelog

## v1.1.0

在 Vditor 之上补齐 Typora 与 SoloMD 的大部分桌面功能，并支持 13 种界面语言。

### Typora 式菜单与多标签
- 统一命令表（`src/renderer/commands.js`，186 条命令）：菜单栏、右键菜单、命令面板、快捷键、快捷键一览全部由同一张表生成。
- 完整菜单栏：文件 / 编辑 / 段落 / 格式 / 视图 / 主题 / 工具 / 帮助；标题 1–6（Ctrl+1~6）、段落（Ctrl+0）、表格（Ctrl+T）、代码块、公式块、引用、列表、任务列表、脚注、目录、YAML、Callout；加粗 / 斜体 / 下划线 / 删除线 / 高亮 / 行内代码 / 公式 / 上下标 / 注释 / 清除样式。
- 编辑区右键菜单：按上下文显示格式、表格行列、图片缩放与对齐、AI、中文排版、插入等。
- 多标签页：拖动排序、中键关闭、Ctrl+Tab 切换、Alt+1~8 跳转、Ctrl+Shift+T 重新打开、关闭其他 / 右侧、移到新窗口；每个标签独立记录编码、换行符、未保存状态与滚动位置；重启后恢复标签。

### Typora 补全
- 自定义 CSS 主题：配置目录 `themes/` 下的 .css（内置 GitHub / Newsprint / Night），主题菜单切换、打开主题文件夹、重新加载。
- 文件夹全文搜索（Ctrl+Shift+F，支持大小写与正则），点击结果跳到对应位置。
- 图片：缩放 25%–150%、左中右对齐（Typora 兼容的 `<img style="zoom">`），打开 / 定位 / 复制路径；PicGo 图床上传。
- 插入图片对话框、YAML Front Matter、文件树重命名 / 新建文件夹。

### SoloMD 工具
- 导出 Word (.docx)、长图 PNG、MDZip (.mdz)、TextBundle (.textpack)，并可直接打开 .mdz / .textpack。
- 版本历史：每次保存自动快照（2 分钟内合并，保留 200 个），行级对比、恢复、在新标签打开。
- 中文排版：OpenCC 简繁转换（简→繁 / 台湾正体 / 香港繁体 / 繁→简）、全角 / 半角标点、中英文自动空格（跳过代码与链接）。
- 章节折叠（不改动 Markdown）、文档缩略图 Minimap。

### 脑图视图 + 白板
- 整篇脑图视图（Ctrl+Alt+M）：由标题与列表生成，点击节点跳转章节，可导出 SVG。
- Excalidraw 白板：独立窗口编辑，场景嵌入 `.excalidraw.svg`，既是文档里的图片又可双击再次编辑，自动保存。

### 本地 AI
- 选中改写（Ctrl+J：润色 / 正式 / 精简 / 扩写 / 纠错 / 中英互译 / 总结 / 起标题 / 转表格 / 自定义）、续写、问当前文档（Ctrl+Shift+J）。
- OpenAI 兼容接口：自动检测本机 Ollama / LM Studio / Jan / llama.cpp；DeepSeek、通义千问、Kimi、智谱、硅基流动、OpenAI、OpenRouter 等 BYOK；API Key 用系统钥匙串加密保存；流式输出。

### 多语言
- 界面语言：简体中文、繁體中文、English、日本語、한국어、Français、Deutsch、Español、Italiano、Português、Русский、Bahasa Melayu、ไทย；默认跟随系统，帮助菜单或偏好设置中切换，即时生效。
- 菜单、右键菜单、托盘、命令面板、侧边栏、状态栏、保存确认对话框、白板均已翻译；Vditor 自带工具栏在其支持的语言下同步切换（意大利语 / 马来语 / 泰语使用英文）。

### 测试
- 冒烟测试覆盖 47 项：多标签、键盘分发、段落 / 格式 / 表格 / 图片、保存与历史、折叠 / Minimap / 脑图 / 阅读、全文搜索、6 种导出、简繁转换、主题、AI（模拟流式接口）、白板、13 种语言切换。

## v1.0.0

首个版本：以 Vditor 4 为核心的本地 Markdown 桌面编辑器。

### 编辑（Vditor）
- 三种编辑模式：即时渲染（Typora 风格，默认）/ 所见即所得 / 分屏预览，`Ctrl+/` 一键切换源码模式。
- 完整离线支持 Vditor 的数学公式（KaTeX）、Mermaid、ECharts、脑图、流程图、Graphviz、五线谱、代码高亮等，无需联网。
- 阅读模式（`Ctrl+Shift+R`）、内容主题（Light / Dark / WeChat / Ant Design）、代码高亮主题、浅色 / 深色 / 跟随系统。

### 写作体验（借鉴 Typora）
- 侧边栏：文件树 + 大纲，支持拖动调整宽度；`Ctrl+P` 快速打开文件夹内文档。
- 专注模式（F8）、打字机模式（F9）、隐藏工具栏的极简界面、字号快速缩放。
- 粘贴 / 拖入图片自动保存到文档旁的 `assets/`（可改为 `${filename}.assets`），以相对路径插入并正确显示。
- 自动保存、未保存标记、关闭前确认、外部修改自动重载。

### 工程能力（借鉴 SoloMD）
- 自动识别 UTF-8 / UTF-8 BOM / UTF-16 / GB18030(GBK)，保存时保留原编码与换行符，可一键转换编码 / 换行符。
- 导出 HTML（自包含样式）、PDF（带书签大纲）、复制为 HTML。
- 命令面板（`Ctrl+Shift+P`）、查找替换（`Ctrl+F` / `Ctrl+H`，不破坏编辑器结构）。

### 桌面集成
- 应用图标、任务栏图标、系统托盘（显示 / 新建 / 打开 / 最近文件 / 关闭到托盘 / 开机启动）。
- 单实例 + 多窗口；`.md` 文件关联；Windows 跳转列表；macOS Dock 菜单。

### 打包发布（参考 kiro-ip-guard）
- 推送 `v*` 标签触发 GitHub Actions：校验版本 → Windows（安装版 + 免安装 onefile ZIP）/ macOS（arm64 + x64 DMG / ZIP）/ Linux（AppImage / deb）→ 生成 SHA256SUMS → 发布 Release（说明取自本文件）。
