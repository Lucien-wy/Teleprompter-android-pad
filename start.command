#!/bin/bash
# 提词器 · 本地预览 / 局域网访问启动脚本
# 用法：双击运行；或在终端执行 ./start.command 8000

set -e
cd "$(dirname "$0")"

PORT="${1:-8000}"

IP=""
if command -v ipconfig >/dev/null 2>&1; then
  IP="$(ipconfig getifaddr en0 2>/dev/null || true)"
  if [ -z "$IP" ]; then
    IP="$(ipconfig getifaddr en1 2>/dev/null || true)"
  fi
fi
if [ -z "$IP" ]; then
  IP="未获取到局域网 IP"
fi

echo "================================================"
echo "  提词器已启动"
echo "  本机访问：   http://127.0.0.1:${PORT}"
echo "  iPad 访问：  http://${IP}:${PORT}"
echo "  （iPad 需与这台 Mac 连接同一个 Wi-Fi）"
echo "  按 Control+C 停止服务"
echo "================================================"
echo

exec python3 -m http.server "$PORT" --bind 0.0.0.0
