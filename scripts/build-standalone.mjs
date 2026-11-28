import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as esbuild from 'esbuild';

const root = process.cwd();
const cssRaw = readFileSync(resolve(root, 'src/style.css'), 'utf8');

const cssMin = await esbuild.transform(cssRaw, {
  loader: 'css',
  minify: true,
});

const jsResult = await esbuild.build({
  stdin: {
    contents: `
      import { Game } from './src/game/Game';
      function boot() {
        const mount = document.getElementById('game-mount');
        const ui = document.getElementById('ui-root');
        if (!mount || !ui) return;
        try {
          new Game(mount, ui);
        } catch (err) {
          ui.innerHTML = '<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#070a12;color:#f8fafc;font-family:sans-serif;padding:24px;text-align:center"><div><h2 style="color:#ff2a6d">Не удалось запустить 3D WebGL</h2><p style="color:#94a3b8;max-width:460px">Откройте файл в современном браузере (Chrome, Edge, Яндекс.Браузер или Firefox) с включённым аппаратным ускорением.</p><pre style="color:#fca5a5;font-size:12px">' + String(err) + '</pre></div></div>';
        }
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
      } else {
        boot();
      }
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
});

const safeCss = cssMin.code.replace(/<\/style/gi, '<\\/style');
const safeJs = jsResult.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const html = `<!DOCTYPE html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>VERA NOIR: Санта-Вера — 3D Open-World Action</title>
    <style>${safeCss}</style>
  </head>
  <body>
    <div id="game-mount"></div>
    <div id="ui-root"></div>
    <script>${safeJs}</script>
  </body>
</html>
`;

const outPath = resolve(root, 'VERA_NOIR_PLAY.html');
writeFileSync(outPath, html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`✓ Standalone offline build ready: VERA_NOIR_PLAY.html (${kb} KB)`);
