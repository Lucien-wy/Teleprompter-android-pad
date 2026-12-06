# 源码目录

所有可执行源码集中在这里，Git 仓库根目录仍是上一级 `Pad提词器/`。

```text
05_源码/
├── web/          Web 编辑页、舞台、遥控页、测试、图标、启动脚本
├── android/      Android WebView 壳、NanoHTTPD 遥控服务、签名构建
├── scripts/      sync-web-assets.sh（Web → Android assets）
│                 copy-latest-apk.sh（刷新根目录最新版 APK）
└── tools/        图标生成脚本
```

## 启动 Web 版

```bash
cd web
python3 -m http.server 8000 --bind 0.0.0.0
```

或：

```bash
./web/start.command
```

## 构建 Android

在仓库根目录执行：

```bash
bash 05_源码/scripts/sync-web-assets.sh
cd 05_源码/android
gradle --no-daemon assembleRelease
```

前置条件：

- JDK 17
- Android SDK 35 / Build Tools 35.0.0
- Gradle 8.11.1
- `05_源码/android/keystore.properties`

## 重要

- `web/` 内的 `index.html`、`app.js`、`styles.css`、`remote/` 通过 `scripts/sync-web-assets.sh` 同步进 APK；
- 不要单独移动这些文件；如果必须调整结构，先改同步脚本和 CI；
- `.signing/` 仍在仓库根目录，不在 `05_源码/` 内。
