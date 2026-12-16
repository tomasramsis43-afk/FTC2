import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

export function serve() {
  const server = http.createServer(async (req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    try {
      // like Vercel's cleanUrls: /hospital serves hospital.html
      const file = !p ? 'index.html' : extname(p) ? p : `${p}.html`;
      const body = await readFile(join(ROOT, file));
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

export async function openPage({ viewport = { width: 1440, height: 900 }, reducedMotion = 'no-preference', args = [], hash = '', path = '' } = {}) {
  const { chromium } = require('playwright');
  const { server, url } = await serve();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...args] });
  const page = await browser.newPage({ viewport, reducedMotion, deviceScaleFactor: 1 });
  const errors = [], requests = [], bytes = { total: 0 };
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => requests.push(r.url()));
  page.on('response', async (r) => { try { bytes.total += (await r.body()).length; } catch {} });
  await page.goto(url + path + hash, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const close = async () => { await browser.close(); server.close(); };
  return { browser, page, errors, requests, bytes, close, url };
}
