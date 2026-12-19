@echo off
setlocal
pushd "%~dp0" || exit /b 1
call tools\launch.cmd --demo
set "RESULT=%errorlevel%"
popd
if not "%RESULT%"=="0" if not "%ARG_NO_BROWSER%"=="1" pause
exit /b %RESULT%
