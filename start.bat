@echo off
chcp 65001 >nul
title Pereval
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node dist\server.cjs
pause
exit /b

:nonode
echo.
echo   Для игры нужна бесплатная программа Node.js.
echo   Сейчас откроется сайт nodejs.org. Установите версию LTS и запустите этот файл ещё раз.
echo.
pause
start https://nodejs.org/
