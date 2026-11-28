import http from 'node:http';
import { attachMultiplayerWebSocket } from './mp-server-core.mjs';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/health' || req.url === '/') {
    const stats = mp.getStats();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        service: 'VERA NOIR: Санта-Вера Multiplayer Relay',
        status: 'ok',
        wsPath: '/mp-ws',
        ...stats,
      })
    );
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const mp = attachMultiplayerWebSocket(server, '/mp-ws');

server.listen(PORT, HOST, () => {
  console.log(`🌐 VERA NOIR Multiplayer Server listening on ws://${HOST}:${PORT}/mp-ws`);
});
