#!/bin/sh
# Run relative to the launcher, even when Finder starts it in the home directory.
fail() {
  printf '\n%s\n' "$1" >&2
  if [ -t 0 ] && [ "$ARG_NO_BROWSER" != 1 ]; then
    printf '按回车键退出…'
    read -r reply
  fi
  exit 1
}

cd -P "$(dirname "$0")/.." || fail '无法进入程序目录。'
[ -f dist/index.html ] && [ -f tools/serve.cjs ] && [ -f server/api.js ] ||
  fail '启动文件不完整。请完整解压 ZIP。源码目录请先运行 npm ci 和 npm run build。'

if [ -d runtime ]; then
  node=./runtime/node
  [ -x "$node" ] || fail '内置 Node.js 缺失或没有执行权限。请用系统归档工具重新解压，或执行 chmod +x runtime/node。'
else
  node=node
  command -v node >/dev/null 2>&1 || fail '未找到 Node.js。请安装 Node.js 24，或下载适合当前系统的免安装包。'
fi

if [ ! -t 0 ] || [ "$ARG_NO_BROWSER" = 1 ]; then
  exec "$node" tools/serve.cjs --open "$@"
fi
"$node" tools/serve.cjs --open "$@" || fail '启动失败。请核对上方提示、系统和处理器架构。'
