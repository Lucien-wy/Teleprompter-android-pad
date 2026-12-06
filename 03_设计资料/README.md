# 设计资料

## 页面效果图

`01_页面效果图/`

- `portrait.png` / `landscape.png`：编辑页
- `remote-portrait.png` / `remote-landscape.png`：遥控页
- `stage-clean.png` / `stage-controls.png`：舞台

## HTML 设计稿

`02_效果图HTML/`

对应 HTML/CSS，可直接在浏览器打开查看。

## 图标方案

`03_图标方案/`

- `第一轮/`：A–D 四个方案
- `第二轮/`：E–H 四个方案
- `最终采用E/`：`icon-e.png` 与深色版 `icon-e-dark.png`

最终应用图标是**方案 E 深色圆角版**（无外圈白底）。

## 当前应用图标

- Android launcher：`android/app/src/main/res/mipmap-*/ic_launcher.png`
- PWA：`icons/icon-192.png`、`icons/icon-512.png`
- 遥控端：`remote/icon.png`
- 编辑页品牌图标：`icons/icon-192.png`

重新生成图标时先改 `最终采用E/icon-e-dark.png`，再同步到上述位置，保持同一视觉。
