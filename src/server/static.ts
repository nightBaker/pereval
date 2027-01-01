import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};
const TEXT = new Set(['.html', '.js', '.css', '.svg', '.webmanifest']);

interface Asset {
  body: Buffer;
  gz: Buffer | null;
  etag: string;
  type: string;
  heavy: boolean;
}

/** Все файлы читаются при старте: запрос не может дотянуться до диска. */
export class StaticFiles {
  private files = new Map<string, Asset>();

  constructor(root: string) {
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else {
          const ext = path.extname(entry.name);
          const body = fs.readFileSync(full);
          this.files.set('/' + path.relative(root, full).split(path.sep).join('/'), {
            body, gz: TEXT.has(ext) ? gzipSync(body) : null, type: TYPES[ext] ?? 'application/octet-stream', heavy: !TEXT.has(ext) || ext === '.svg',
            etag: `"${createHash('sha1').update(body).digest('base64url').slice(0, 16)}"`,
          });
        }
      }
    };
    walk(root);
  }

  send(name: string, req: IncomingMessage, res: ServerResponse): boolean {
    const file = this.files.get(name);
    if (!file) return false;
    res.setHeader('ETag', file.etag);
    res.setHeader('Cache-Control', file.heavy ? 'public, max-age=86400' : 'no-cache');
    if (req.headers['if-none-match'] === file.etag) {
      res.writeHead(304).end();
      return true;
    }
    res.setHeader('Content-Type', file.type);
    res.setHeader('Vary', 'Accept-Encoding');
    const gz = file.gz && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    if (gz) res.setHeader('Content-Encoding', 'gzip');
    const body = gz ? file.gz! : file.body;
    res.setHeader('Content-Length', body.length);
    res.writeHead(200);
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  }
}
