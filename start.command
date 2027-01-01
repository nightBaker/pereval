#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Для игры нужна бесплатная программа Node.js."
  echo "  Установите версию LTS с сайта https://nodejs.org и запустите этот файл ещё раз."
  echo
  exit 1
fi
exec node dist/server.cjs
