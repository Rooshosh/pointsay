/** The person's dev server in tests: a page, and pointsay in front of it. */
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { PointsayServer } from '../../dist/index.js';

export async function servePage(file = new URL('../pages/shop.html', import.meta.url), handle) {
  const html = await readFile(file);
  const server = http.createServer((request, response) => {
    if (handle?.(request, response)) return;
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: new URL(`http://localhost:${server.address().port}/`), close: () => server.closeAllConnections() ?? server.close() };
}

export async function servePointsay(target, more = {}) {
  const server = new PointsayServer({ target, port: 0, model: 'base', folder: process.cwd(), ...more });
  await server.listen();
  return server;
}
