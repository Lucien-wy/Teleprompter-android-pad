#!/bin/bash
# 把 04_发布安装包 中最新的 release APK 复制为仓库根目录的「提词器-vX.Y.Z.apk」。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SRC_DIR="$ROOT/04_发布安装包"

APK="$(find "$SRC_DIR" -type f -name 'teleprompter-v*-release.apk' -print0 \
  | xargs -0 ls -t 2>/dev/null | head -1 || true)"

if [ -z "${APK:-}" ] || [ ! -f "$APK" ]; then
  echo "错误：没有找到 release APK，请先下载/构建到 04_发布安装包/当前版本/"
  exit 1
fi

RAW_VERSION="$(basename "$APK" | sed -E 's/^teleprompter-(v[0-9.]+)-release\.apk$/\1/')"
VERSION="V${RAW_VERSION#v}"
DEST="$ROOT/提词器-${RAW_VERSION}.apk"
INFO="$ROOT/提词器-${RAW_VERSION}-说明.txt"

# 根目录只保留当前版本；旧版本归档在 04_发布安装包/历史版本。
rm -f "$ROOT"/提词器-v*.apk

cp "$APK" "$DEST"
chmod 644 "$DEST"
SHA="$(shasum -a 256 "$DEST" | awk '{print $1}')"
NOW="$(date '+%Y-%m-%d %H:%M')"

cat > "$INFO" <<TXT
提词器

版本：${VERSION}
APK：$(basename "$DEST")
SHA-256：${SHA}
来源：${APK#$ROOT/}
更新时间：${NOW}
GitHub Releases：https://github.com/Lucien-wy/Teleprompter-android-pad/releases

安装：
adb install -r "$(basename "$DEST")"
TXT

echo "已复制：$DEST"
echo "版本：$VERSION"
echo "SHA-256：$SHA"
