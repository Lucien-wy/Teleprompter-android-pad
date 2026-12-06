#!/bin/bash
# 把 05_源码/web 同步到 05_源码/android/app/src/main/assets/www（构建生成物，不手工修改）。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SOURCE="$ROOT/web"
DEST="$ROOT/android/app/src/main/assets/www"

rm -rf "$DEST"
mkdir -p "$DEST"

cp "$SOURCE/index.html" "$DEST/"
cp "$SOURCE/styles.css" "$DEST/"
cp "$SOURCE/core.js" "$DEST/"
cp "$SOURCE/voice.js" "$DEST/"
cp "$SOURCE/app.js" "$DEST/"
cp "$SOURCE/manifest.json" "$DEST/"
cp -R "$SOURCE/icons" "$DEST/icons"
cp -R "$SOURCE/vendor" "$DEST/vendor"
cp -R "$SOURCE/remote" "$DEST/remote"

# 打包进 APK 的页面资源不得依赖网络。
if grep -R -n -E "https?://" "$DEST" --include="*.html" --include="*.css" --include="*.js"     --exclude-dir=vendor >/dev/null; then
  echo "错误：assets 中发现外部 URL，拒绝打包："
  grep -R -n -E "https?://" "$DEST" --include="*.html" --include="*.css" --include="*.js"     --exclude-dir=vendor
  exit 1
fi

for required in index.html styles.css core.js voice.js app.js manifest.json icons/icon-192.png   remote/index.html remote/remote.css remote/remote.js remote/icon.png; do
  if [ ! -e "$DEST/$required" ]; then
    echo "错误：缺少 $required"
    exit 1
  fi
done

echo "Web 资源已同步到：$DEST"
find "$DEST" -type f | sort
