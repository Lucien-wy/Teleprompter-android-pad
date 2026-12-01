#!/bin/bash
# 把根目录 Web 资源同步到 Android assets/www（构建生成物，不手工修改）。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/android/app/src/main/assets/www"

rm -rf "$DEST"
mkdir -p "$DEST"

cp "$ROOT/index.html" "$DEST/"
cp "$ROOT/styles.css" "$DEST/"
cp "$ROOT/core.js" "$DEST/"
cp "$ROOT/voice.js" "$DEST/"
cp "$ROOT/app.js" "$DEST/"
cp "$ROOT/manifest.json" "$DEST/"
cp -R "$ROOT/icons" "$DEST/icons"
cp -R "$ROOT/vendor" "$DEST/vendor"
cp -R "$ROOT/remote" "$DEST/remote"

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
