@echo off
chcp 65001 >nul
title Перевал
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Для игры нужна бесплатная программа Node.js.
  echo   Сейчас откроется сайт nodejs.org. Установите версию LTS и запустите этот файл ещё раз.
  echo.
  pause
  start https://nodejs.org/
  exit /b 1
)
node dist\server.cjs
pause
