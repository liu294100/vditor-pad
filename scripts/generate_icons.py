from __future__ import annotations

"""生成 VditorPad 图标（无字体依赖，纯几何绘制，16x16 下仍清晰）。

输出：
  build/icon.ico   Windows 安装包 / exe / 任务栏图标（16~256 多尺寸）
  build/icon.icns  macOS 应用图标
  build/icon.png   1024 原图（electron-builder 兜底 / Linux）
  assets/icon.png        窗口图标 512
  assets/icon-64.png     关于页 / 通知图标
  assets/tray.png        托盘图标 16（Windows / Linux）
  assets/tray@2x.png     托盘图标 32（高 DPI）
  assets/trayTemplate.png / trayTemplate@2x.png  macOS 菜单栏模板图标（黑色 + 透明）
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
ASSETS = ROOT / "assets"
CANVAS = 1024


def gradient_tile(size: int) -> Image.Image:
    """左上 #4f8cff → 右下 #2bc0a4 的对角渐变。"""
    top = (79, 140, 255)
    bottom = (32, 178, 150)
    grad = Image.new("RGBA", (size, size))
    px = grad.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            px[x, y] = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,)
    return grad


def draw_mark(draw: ImageDraw.ImageDraw, color, scale: float = 1.0, ox: int = 0, oy: int = 0) -> None:
    """“M↓” Markdown 标记：几何 M + 向下箭头。坐标基于 1024 画布。"""

    def p(x, y):
        return (ox + x * scale, oy + y * scale)

    w = int(78 * scale)
    # M
    draw.line([p(200, 730), p(200, 300)], fill=color, width=w)
    draw.line([p(200, 300), p(370, 520)], fill=color, width=w)
    draw.line([p(370, 520), p(540, 300)], fill=color, width=w)
    draw.line([p(540, 300), p(540, 730)], fill=color, width=w)
    # 圆角端点
    r = w / 2
    for x, y in [(200, 730), (200, 300), (540, 300), (540, 730), (370, 520)]:
        cx, cy = p(x, y)
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color)
    # ↓ 箭头
    draw.line([p(720, 300), p(720, 640)], fill=color, width=w)
    cx, cy = p(720, 300)
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color)
    draw.polygon([p(600, 590), p(840, 590), p(720, 750)], fill=color)


def build_icon() -> Image.Image:
    image = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    mask = Image.new("L", (CANVAS, CANVAS), 0)
    ImageDraw.Draw(mask).rounded_rectangle((40, 40, 984, 984), radius=230, fill=255)
    image.paste(gradient_tile(CANVAS), (0, 0), mask)
    draw = ImageDraw.Draw(image)
    # 内描边，提升小尺寸辨识度
    draw.rounded_rectangle((40, 40, 984, 984), radius=230, outline=(255, 255, 255, 70), width=18)
    # 纸张底板
    draw.rounded_rectangle((140, 190, 884, 850), radius=90, fill=(255, 255, 255, 245))
    draw_mark(draw, (37, 99, 235, 255))
    # 右下角笔尖徽标（编辑器含义）
    draw.ellipse((700, 700, 930, 930), fill=(15, 23, 42, 255), outline=(255, 255, 255, 255), width=20)
    draw.polygon([(760, 870), (790, 780), (870, 740), (840, 820)], fill=(255, 255, 255, 255))
    draw.line([(770, 860), (835, 790)], fill=(15, 23, 42, 255), width=10)
    return image


def build_tray(size: int, template: bool) -> Image.Image:
    big = 256
    image = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if template:
        # macOS 模板图：纯黑 + 透明，系统自动适配深浅色菜单栏
        draw.rounded_rectangle((8, 28, 248, 228), radius=40, outline=(0, 0, 0, 255), width=22)
        draw_mark(draw, (0, 0, 0, 255), scale=0.25, ox=0, oy=0)
    else:
        mask = Image.new("L", (big, big), 0)
        ImageDraw.Draw(mask).rounded_rectangle((4, 4, 252, 252), radius=56, fill=255)
        image.paste(gradient_tile(big), (0, 0), mask)
        draw = ImageDraw.Draw(image)
        draw_mark(draw, (255, 255, 255, 255), scale=0.25, ox=0, oy=2)
    return image.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    BUILD.mkdir(parents=True, exist_ok=True)
    ASSETS.mkdir(parents=True, exist_ok=True)
    master = build_icon()
    lanczos = Image.Resampling.LANCZOS
    master.save(BUILD / "icon.png", "PNG")
    master.save(
        BUILD / "icon.ico",
        "ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    master.save(BUILD / "icon.icns", "ICNS")
    # 文件关联图标（electron-builder 默认查找 build/<首个扩展名>.ico / .icns）
    master.save(BUILD / "md.ico", "ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    master.save(BUILD / "md.icns", "ICNS")
    master.resize((512, 512), lanczos).save(ASSETS / "icon.png", "PNG")
    master.resize((64, 64), lanczos).save(ASSETS / "icon-64.png", "PNG")
    master.save(ASSETS / "icon.ico", "ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (256, 256)])
    build_tray(16, False).save(ASSETS / "tray.png", "PNG")
    build_tray(32, False).save(ASSETS / "tray@2x.png", "PNG")
    build_tray(16, True).save(ASSETS / "trayTemplate.png", "PNG")
    build_tray(32, True).save(ASSETS / "trayTemplate@2x.png", "PNG")
    print("Generated:")
    for folder in (BUILD, ASSETS):
        for path in sorted(folder.glob("*")):
            if path.is_file():
                print(f"  {path.relative_to(ROOT)} ({path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
