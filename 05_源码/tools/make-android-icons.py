#!/usr/bin/env python3
"""从现有 PWA 图标生成 Android launcher mipmap 图标。"""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "web", "icons", "icon-512.png")
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")

DENSITIES = {
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}


def main():
    source = Image.open(SRC).convert("RGBA")
    for density, size in DENSITIES.items():
        out_dir = os.path.join(RES, "mipmap-" + density)
        os.makedirs(out_dir, exist_ok=True)
        icon = source.resize((size, size), Image.LANCZOS)
        path = os.path.join(out_dir, "ic_launcher.png")
        icon.save(path, "PNG")
        print("wrote", path)


if __name__ == "__main__":
    main()
