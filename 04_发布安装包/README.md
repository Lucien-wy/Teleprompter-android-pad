# 发布安装包

本目录存放本地 APK 归档，APK 和旧版本不进入 Git，只保留说明与校验文件。

- `当前版本/`：V1.6.5 的 APK、SHA-256、安装说明。
- `历史版本/`：V1.0.0 到 V1.6.2 的历史 APK 和校验文件。

仓库根目录另有一份当前版本 APK，按版本号命名：

```text
提词器-v1.6.5.apk
```

每次发布后用以下脚本刷新（会删除根目录旧版 APK，只保留当前版本）：

```bash
bash 05_源码/scripts/copy-latest-apk.sh
```

根目录当前版本 APK 会进入 Git；`04_发布安装包/` 内的版本化 APK 和历史归档不会进入 Git。

正式下载请优先使用 GitHub Release：
https://github.com/Lucien-wy/Teleprompter-android-pad/releases
