import path from 'node:path';
import { startApp } from './app.ts';
import { joinOrigins } from './net.ts';

declare const __dirname: string;

const port = Number(process.env.PORT ?? 3000);
const dataDir = process.env.DATA_DIR === 'off' ? null : path.resolve(process.env.DATA_DIR ?? path.join(__dirname, '..', 'data'));
const publicUrl = process.env.PUBLIC_URL || undefined;
const pace = process.env.BOT_PACE ? Number(process.env.BOT_PACE) : undefined;

startApp({ port, publicDir: path.join(__dirname, 'public'), dataDir, publicUrl, pace }).then(
  (app) => {
    const urls = joinOrigins(undefined, false, app.port, publicUrl);
    console.log('\n  Мегаполис запущен\n');
    const at = urls.map((u) => u.replace(/^http:\/\//, ''));
    console.log('  1. Откройте в браузере телевизора:');
    for (const [i, u] of at.entries()) console.log(`       ${i ? 'или ' : ''}${u}`);
    console.log('  2. Наведите камеры телефонов на QR-код.\n');
    console.log(`  Телевизор подключён к этому компьютеру кабелем? Откройте здесь localhost:${app.port}`);
    console.log('  Остановить игру: Ctrl+C. Начатая партия сохранится.\n');
    const stop = () => {
      app.stop().finally(() => process.exit(0));
      setTimeout(() => process.exit(0), 1500).unref();
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  },
  (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') console.error(`Порт ${port} занят. Может быть, игра уже запущена? Другой порт задаёт переменная PORT, например PORT=3001.`);
    else console.error(e);
    process.exit(1);
  },
);
