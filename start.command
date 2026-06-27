#!/bin/bash
cd "$(dirname "$0")" || exit 1

PORT=${PORT:-4173}

if lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "服务已在运行，直接打开浏览器…"
  open "http://localhost:$PORT"
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "❌ 未找到 node，请先安装 Node.js。"
  echo "（按回车键关闭）"; read -r; exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "❌ 未找到 npm，请先安装 Node.js。"
  echo "（按回车键关闭）"; read -r; exit 1
fi

if [ ! -d node_modules ]; then
  echo "正在安装依赖…"
  NPM_CONFIG_CACHE="$PWD/.npm-cache" npm install
fi

echo "正在启动公开版聊天记录看板…"
( sleep 1.4 && open "http://localhost:$PORT" ) &
PORT=$PORT npm run dev

echo ""
echo "服务已停止。（按回车键关闭）"
read -r
