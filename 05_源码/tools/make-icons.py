#!/usr/bin/env python3
"""生成 PWA 图标（深色底 + 文稿横线 + 向上箭头）。"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "web", "icons")
os.makedirs(OUT, exist_ok=True)


def make(size):
    scale = size / 512.0
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle(
        [0, 0, size - 1, size - 1],
        radius=int(112 * scale),
        fill=(17, 17, 19, 255),
    )

    white = (255, 255, 255, 242)
    lines = [
        (112, 120, 400, 34),
        (112, 182, 352, 34),
        (112, 244, 256, 34),
    ]
    for x0, y0, x1, h in lines:
        draw.rounded_rectangle(
            [int(x0 * scale), int(y0 * scale), int(x1 * scale), int((y0 + h) * scale)],
            radius=int(h * scale / 2),
            fill=white,
        )

    # 向上箭头
    draw.polygon(
        [
            (int(256 * scale), int(300 * scale)),
            (int(160 * scale), int(396 * scale)),
            (int(352 * scale), int(396 * scale)),
        ],
        fill=white,
    )
    draw.rounded_rectangle(
        [int(238 * scale), int(360 * scale), int(274 * scale), int(460 * scale)],
        radius=int(18 * scale),
        fill=white,
    )
    return img


for px in (192, 512):
    path = os.path.join(OUT, "icon-%d.png" % px)
    make(px).save(path, "PNG")
    print("wrote", path)
