import fs from 'node:fs';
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

const html = fs.readFileSync(indexPath, 'utf8');
const assetsDir = path.join(distDir, 'assets');
const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
const jsFiles = assetFiles.filter((f) => f.endsWith('.js'));
const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));

const allJs = jsFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');
const allCss = cssFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');

// Strict Yandex Games moderation checklist validation
const checks = [
  {
    name: 'index.html in root contains <script src="/sdk.js">',
    ok: /<script[^>]*src="\/sdk\.js"[^>]*>/i.test(html),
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
    name: 'Zero external CDN/Google Fonts/script URLs in index.html & CSS',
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
    name: 'Tab visibility & focus auto-pause integrated',
    ok: allJs.includes('visibilitychange') && allJs.includes('setPlatformPaused'),
  },
  {
    name: 'No sdk.js stub accidentally copied into dist/',
    ok: !fs.existsSync(path.join(distDir, 'sdk.js')),
  },
];

let failed = 0;
console.log('\n🔍 Yandex Games Moderation Pre-Flight Check:');
for (const c of checks) {
  console.log(`  ${c.ok ? '✅' : '❌'} ${c.name}`);
  if (!c.ok) failed++;
}

if (failed > 0) {
  console.error(`\n❌ Pre-flight failed with ${failed} issue(s). Fix before uploading to Yandex Games.`);
  process.exit(1);
}

// Create clean ZIP archive with index.html directly at root (required by Yandex Games Console)
if (fs.existsSync(outZip)) {
  fs.unlinkSync(outZip);
}

execFileSync('zip', ['-r', '-9', outZip, '.'], { cwd: distDir, stdio: 'pipe' });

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

console.log(`\n📦 Built Yandex Games release archive: yandex-games-release.zip`);
console.log(`   Size: ${zipSizeKB} KB (${zipSizeMB} MB — Yandex limit is 100 MB)`);
console.log(`   Files in archive (${zipEntries.length}): ${zipEntries.join(', ')}\n`);
