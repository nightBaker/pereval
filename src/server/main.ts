import path from 'node:path';
import { startApp } from './app.ts';
import { joinOrigins } from './net.ts';

declare const __dirname: string;

const port = Number(process.env.PORT ?? 3000);
const dataDir = process.env.DATA_DIR === 'off' ? null : path.resolve(process.env.DATA_DIR ?? path.join(__dirname, '..', 'data'));
const publicUrl = process.env.PUBLIC_URL || undefined;

startApp({ port, publicDir: path.join(__dirname, 'public'), dataDir, publicUrl }).then(
  (app) => {
    const urls = joinOrigins(undefined, false, app.port, publicUrl);
    console.log('\n  Перевал запущен\n');
    console.log(`  На этом компьютере:  http://localhost:${app.port}/tv`);
    console.log(`  На телевизоре:       ${urls[0]}/tv`);
    for (const u of urls.slice(1)) console.log(`  или                  ${u}/tv`);
    console.log('\n  Телефоны входят по QR-коду с экрана. Остановить: Ctrl+C\n');
    const stop = () => {
      app.stop().finally(() => process.exit(0));
      setTimeout(() => process.exit(0), 1500).unref();
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  },
  (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') console.error(`Порт ${port} занят. Запустите с другим: PORT=3001 npm start`);
    else console.error(e);
    process.exit(1);
  },
);
