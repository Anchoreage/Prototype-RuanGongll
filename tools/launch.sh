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
[ -f tools/serve.cjs ] && [ -f server/api.js ] ||
  fail '启动文件不完整。请重新完整解压 ZIP。'

if [ -d runtime ]; then
  node=./runtime/node
  [ -x "$node" ] ||
    fail '免安装包不完整，内置 Node.js 缺失或没有执行权限。请重新解压，或执行 chmod +x runtime/node。'
else
  node=node
  command -v node >/dev/null 2>&1 ||
    fail '未找到 Node.js。请安装 Node.js 24，或下载适合当前系统的免安装包。'
fi

if [ ! -f dist/index.html ]; then
  [ ! -d runtime ] ||
    fail '免安装包不完整，缺少 dist/index.html。请重新完整解压免安装包。'
  [ -f package.json ] && [ -f package-lock.json ] ||
    fail '源码文件不完整，缺少 package.json 或 package-lock.json。请重新下载源码 ZIP。'
  command -v npm >/dev/null 2>&1 ||
    fail '已找到 Node.js，但缺少 npm，无法自动构建。请重新安装 Node.js 24。'
  printf '\n首次运行需要准备前端资源，正在自动安装依赖并构建。\n此步骤只需执行一次，请保持窗口开启。\n\n'
  npm ci --no-audit --no-fund &&
    npm run build &&
    [ -f dist/index.html ] ||
    fail '自动准备失败。请检查网络连接和上方错误信息，或改用适合当前系统的免安装包。'
fi

if [ ! -t 0 ] || [ "$ARG_NO_BROWSER" = 1 ]; then
  exec "$node" tools/serve.cjs --open "$@"
fi
"$node" tools/serve.cjs --open "$@" || fail '启动失败。请核对上方提示、系统和处理器架构。'
