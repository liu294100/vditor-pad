# VditorPad 语法示例

> VditorPad 以 [Vditor](https://b3log.org/vditor/) 为核心，默认使用 **即时渲染**（Typora 风格）。按 `Ctrl+/` 切换源码，`Ctrl+Shift+P` 打开命令面板。

[toc]

## 文本样式

**加粗**、*斜体*、~~删除线~~、==高亮==、`行内代码`、上标 X^2^、下标 H~2~O、[链接](https://b3log.org/vditor/)、脚注[^1]。

## 列表

- 无序列表
  - 嵌套项
1. 有序列表
2. 第二项

- [x] 已完成的任务
- [ ] 待办任务

## 引用与提示块

> 普通引用

> [!TIP]
> 这是一个 Callout 提示块（GitHub 风格）。

## 表格

| 功能 | 快捷键 | 说明 |
| :--- | :---: | ---: |
| 保存 | Ctrl+S | 支持自动保存 |
| 查找 | Ctrl+F | 支持替换 |
| 专注模式 | F8 | 淡化非当前段落 |

## 代码

```js
function hello(name) {
  console.log(`Hello, ${name}!`);
}
```

## 数学公式

行内公式 $E = mc^2$，块级公式：

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

## 图表

```mermaid
graph LR
  A[写作] --> B{满意?}
  B -- 是 --> C[导出 PDF / HTML]
  B -- 否 --> A
```

```echarts
{
  "xAxis": { "type": "category", "data": ["周一", "周二", "周三", "周四", "周五"] },
  "yAxis": { "type": "value" },
  "series": [{ "data": [820, 932, 901, 934, 1290], "type": "line", "smooth": true }]
}
```

```mindmap
- VditorPad
  - 编辑
    - 即时渲染
    - 所见即所得
    - 分屏
  - 文件
    - 文件树
    - 快速打开
  - 导出
    - HTML
    - PDF
```

## 图片

直接粘贴截图或把图片拖进来，图片会保存到文档旁的 `assets/` 目录，并以相对路径插入。

---

[^1]: 这是脚注内容。
