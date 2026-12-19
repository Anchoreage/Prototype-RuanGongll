@echo off
setlocal
title Legal Argument Prototype
chcp 65001 >nul
if not exist "dist\index.html" goto missing
if not exist "tools\serve.cjs" goto missing
if not exist "server\api.js" goto missing
if exist "runtime\" (
  if not exist "runtime\node.exe" goto missing
  set "NODE=runtime\node.exe"
) else (
  where.exe node.exe >nul 2>nul || goto no_node
  set "NODE=node.exe"
)
"%NODE%" tools\serve.cjs --open %1
exit /b %errorlevel%

:missing
echo [错误] 请先完整解压 ZIP。源码目录请先运行 npm ci 和 npm run build。
exit /b 1

:no_node
echo [错误] 未找到 Node.js。请安装 Node.js 24，或下载 Windows 免安装包。
exit /b 1
