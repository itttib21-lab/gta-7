import { defineConfig, Plugin } from 'vite';
import { attachMultiplayerWebSocket } from './server/mp-server-core.mjs';

function veraNoirMultiplayerPlugin(): Plugin {
  return {
    name: 'vera-noir-multiplayer-ws',
    configureServer(server) {
      if (server.httpServer) {
        const mp = attachMultiplayerWebSocket(server.httpServer, '/mp-ws');
        server.middlewares.use('/mp-health', (_req, res) => {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, wsPath: '/mp-ws', ...mp.getStats() }));
        });
      }
    },
    configurePreviewServer(server) {
      if (server.httpServer) {
        attachMultiplayerWebSocket(server.httpServer, '/mp-ws');
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [veraNoirMultiplayerPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    cors: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
