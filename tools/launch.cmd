@echo off
setlocal EnableExtensions
title Legal Argument Prototype
chcp 65001 >nul
if not exist "tools\serve.cjs" goto missing
if not exist "server\api.js" goto missing
if exist "runtime\" (
  if not exist "runtime\node.exe" goto missing_runtime
  set "NODE=runtime\node.exe"
) else (
  where.exe node.exe >nul 2>nul || goto no_node
  set "NODE=node.exe"
)

if exist "dist\index.html" goto run
if exist "runtime\" goto missing_runtime
if not exist "package.json" goto missing_source
if not exist "package-lock.json" goto missing_source
where.exe npm.cmd >nul 2>nul || goto no_npm

echo [提示] 首次运行需要准备前端资源，正在自动安装依赖并构建。
echo [提示] 此步骤只需执行一次，请保持窗口开启。
call npm.cmd ci --no-audit --no-fund
if errorlevel 1 goto build_failed
call npm.cmd run build
if errorlevel 1 goto build_failed
if not exist "dist\index.html" goto build_failed

:run
"%NODE%" tools\serve.cjs --open %1
exit /b %errorlevel%

:missing
echo [错误] 启动文件不完整。请重新完整解压 ZIP。
exit /b 1

:missing_source
echo [错误] 源码文件不完整，缺少 package.json 或 package-lock.json。
echo [提示] 请重新下载源码 ZIP，或改用 GitHub Releases 中的免安装包。
exit /b 1

:missing_runtime
echo [错误] 免安装包不完整，缺少 dist\index.html 或 runtime\node.exe。
echo [提示] 请重新完整解压免安装包。
exit /b 1

:no_node
echo [错误] 未找到 Node.js，无法自动准备源码。
echo [提示] 请安装 Node.js 24，或直接下载 GitHub Releases 中的 Windows 免安装包。
exit /b 1

:no_npm
echo [错误] 已找到 Node.js，但缺少 npm，无法自动构建。
echo [提示] 请重新安装 Node.js 24，或直接使用 Windows 免安装包。
exit /b 1

:build_failed
echo [错误] 自动准备失败。请检查网络连接、上方错误信息和 Node.js 安装。
echo [提示] 仍无法解决时，请直接使用 GitHub Releases 中的 Windows 免安装包。
exit /b 1
