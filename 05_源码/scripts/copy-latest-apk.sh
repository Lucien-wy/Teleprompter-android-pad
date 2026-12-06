#!/bin/bash
# 把 04_发布安装包 中最新的 release APK 复制为仓库根目录的「提词器-vX.Y.Z.apk」。
# 根目录只保留 APK；说明文字统一放在 04_发布安装包/ 内。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC_DIR="$ROOT/04_发布安装包"

# 注意：find 没有结果时不能直接 xargs ls，否则 ls 会列当前目录。
APK="$(find "$SRC_DIR" -type f -name 'teleprompter-v*-release.apk' \
  -exec ls -t {} + 2>/dev/null | head -1 || true)"

if [ -z "${APK:-}" ] || [ ! -f "$APK" ]; then
  echo "错误：没有找到 release APK，请先下载/构建到 04_发布安装包/当前版本/"
  exit 1
fi

RAW_VERSION="$(basename "$APK" | sed -E 's/^teleprompter-(v[0-9.]+)-release\.apk$/\1/')"
VERSION="V${RAW_VERSION#v}"
DEST="$ROOT/提词器-${RAW_VERSION}.apk"

# 根目录只保留当前版本；旧版本归档在 04_发布安装包/历史版本。
rm -f "$ROOT"/提词器-v*.apk

cp "$APK" "$DEST"
chmod 644 "$DEST"
SHA="$(shasum -a 256 "$DEST" | awk '{print $1}')"

echo "已复制：$DEST"
echo "版本：$VERSION"
echo "SHA-256：$SHA"
echo "说明：04_发布安装包/当前版本/安装说明.md"
