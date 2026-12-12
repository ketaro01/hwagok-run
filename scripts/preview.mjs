import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const page = new URL('../index.html', import.meta.url);
const server = createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  if (path !== '/' && path !== '/index.html') {
    response.writeHead(404).end();
    return;
  }
  try {
    const html = await readFile(page);
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(html);
  } catch {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('index.html을 읽을 수 없습니다. npm run build로 지도를 생성해 주세요.');
  }
});

server.listen(5173, '127.0.0.1', () => {
  console.log('화곡동 입체지도 http://127.0.0.1:5173/');
});
