import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const distDir = path.resolve(rootDir, 'dist');
const outZip = path.resolve(rootDir, 'yandex-games-release.zip');

if (!fs.existsSync(distDir)) {
  console.error('❌ dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const indexPath = path.join(distDir, 'index.html');
if (!fs.existsSync(indexPath)) {
  console.error('❌ dist/index.html not found.');
  process.exit(1);
}

// Create clean temporary staging copy where index.html combines official Yandex Games /sdk.js
// with GamePush Multi-CDN SDK Loader (Project #34135) + GamePush Multiplayer support.
const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vera-yandex-'));
try {
  fs.cpSync(distDir, stageDir, { recursive: true });
  const stageIndexPath = path.join(stageDir, 'index.html');
  let html = fs.readFileSync(stageIndexPath, 'utf8');

  // Keep GamePush Multi-CDN SDK Loader intact and inject official Yandex Games /sdk.js in <head>
  if (!/<script[^>]*src="\/sdk\.js"[^>]*>/i.test(html)) {
    html = html.replace(
      /<\/head>/i,
      '    <!-- Official Yandex Games SDK v2 (automatically served by Yandex Games platform) -->\n    <script src="/sdk.js"></script>\n  </head>'
    );
  }
  fs.writeFileSync(stageIndexPath, html, 'utf8');

  const assetsDir = path.join(stageDir, 'assets');
  const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
  const jsFiles = assetFiles.filter((f) => f.endsWith('.js'));
  const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));

  const allJs = jsFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');
  const allCss = cssFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');

  const checks = [
    {
      name: 'index.html in root contains <script src="/sdk.js">',
      ok: /<script[^>]*src="\/sdk\.js"[^>]*>/i.test(html),
    },
    {
      name: 'index.html contains GamePush SDK Loader (Project ID: 34135, onGPInit)',
      ok: html.includes('projectId=34135') && html.includes('onGPInit') && html.includes('GP_PROJECT_ID'),
    },
    {
      name: 'Relative asset paths (./assets/...), no broken absolute /assets/ paths',
      ok: !/(src|href)="\/assets\//i.test(html) && /\.\/assets\//.test(html),
    },
    {
      name: 'Viewport meta with user-scalable=no for mobile/tablet compliance',
      ok: /user-scalable=no/i.test(html),
    },
    {
      name: 'Zero raw external https:// URLs in index.html & CSS',
      ok: !/https?:\/\//i.test(html) && !/https?:\/\//i.test(allCss),
    },
    {
      name: 'Yandex SDK LoadingAPI.ready() present in bundle',
      ok: allJs.includes('LoadingAPI'),
    },
    {
      name: 'Yandex SDK GameplayAPI start/stop present in bundle',
      ok: allJs.includes('GameplayAPI'),
    },
    {
      name: 'Yandex SDK Fullscreen & Rewarded ads integrated',
      ok: allJs.includes('showFullscreenAdv') && allJs.includes('showRewardedVideo'),
    },
    {
      name: 'GamePush SDK (gameStart, gameplayStart, ads, player) integrated in bundle',
      ok:
        allJs.includes('gameStart') &&
        allJs.includes('gameplayStart') &&
        allJs.includes('showFullscreen') &&
        allJs.includes('showRewarded'),
    },
    {
      name: 'GamePush Multiplayer (gp.channels + gp.multiplayer, vera_room) integrated in bundle',
      ok:
        allJs.includes('vera_room') &&
        allJs.includes('createChannel') &&
        allJs.includes('fetchChannels') &&
        allJs.includes('multiplayer'),
    },
    {
      name: 'Yandex Turbo Low-Latency MP (Binary P2P UDP + 1ms Fast-Lane + GP Fast) bundled',
      ok:
        allJs.includes('vera_noir_turbo_') &&
        allJs.includes('max-bundle') &&
        allJs.includes('rtc_sig') &&
        allJs.includes('vera_gp_ch_'),
    },
    {
      name: 'Tab visibility & focus auto-pause integrated',
      ok: allJs.includes('visibilitychange') && allJs.includes('setPlatformPaused'),
    },
    {
      name: 'No sdk.js stub accidentally copied into archive',
      ok: !fs.existsSync(path.join(stageDir, 'sdk.js')),
    },
  ];

  let failed = 0;
  console.log('\n🔍 Yandex Games + GamePush + Multiplayer Pre-Flight Check:');
  for (const c of checks) {
    console.log(`  ${c.ok ? '✅' : '❌'} ${c.name}`);
    if (!c.ok) failed++;
  }

  if (failed > 0) {
    console.error(`\n❌ Pre-flight failed with ${failed} issue(s). Fix before uploading to Yandex Games.`);
    process.exit(1);
  }

  if (fs.existsSync(outZip)) {
    fs.unlinkSync(outZip);
  }

  execFileSync('zip', ['-r', '-9', outZip, '.'], { cwd: stageDir, stdio: 'pipe' });

  const zipStat = fs.statSync(outZip);
  const zipSizeKB = (zipStat.size / 1024).toFixed(1);
  const zipSizeMB = (zipStat.size / (1024 * 1024)).toFixed(2);
  const zipEntries = execFileSync('unzip', ['-Z1', outZip], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .filter(Boolean);

  if (!zipEntries.includes('index.html')) {
    console.error('❌ Archive check failed: index.html is not at the root of yandex-games-release.zip!');
    process.exit(1);
  }

  console.log(`\n📦 Built Yandex Games + GamePush release archive: yandex-games-release.zip`);
  console.log(`   Size: ${zipSizeKB} KB (${zipSizeMB} MB — Yandex limit is 100 MB)`);
  console.log(`   Files in archive (${zipEntries.length}): ${zipEntries.join(', ')}\n`);
} finally {
  fs.rmSync(stageDir, { recursive: true, force: true });
}
