import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = process.cwd();
const distDir = path.resolve(rootDir, 'dist');
const outZip = path.resolve(rootDir, 'gamepush-release.zip');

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
const allJs = jsFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');

const checks = [
  {
    name: 'GamePush projectId=34135 configured in index.html',
    ok: html.includes('projectId=34135'),
  },
  {
    name: 'GamePush publicToken configured in index.html',
    ok: html.includes('publicToken=j5LGw1rKAxRzlb8jBJCmshyTbjdxRpNr'),
  },
  {
    name: 'GamePush callback=onGPInit loader present in index.html',
    ok: html.includes('callback=onGPInit') && html.includes('window.onGPInit'),
  },
  {
    name: 'Relative asset paths (./assets/...), ready for GamePush CDN / platform hosting',
    ok: !/(src|href)="\/assets\//i.test(html) && /\.\/assets\//.test(html),
  },
  {
    name: 'Viewport meta with user-scalable=no for mobile/tablet compliance',
    ok: /user-scalable=no/i.test(html),
  },
  {
    name: 'GamePush lifecycle (gameStart / gameplayStart / gameplayStop) bundled',
    ok: allJs.includes('gameStart') && allJs.includes('gameplayStart') && allJs.includes('gameplayStop'),
  },
  {
    name: 'GamePush Ads (showFullscreen & showRewardedVideo) bundled',
    ok: allJs.includes('showFullscreen') && allJs.includes('showRewardedVideo'),
  },
  {
    name: 'GamePush Cloud Save (player.sync) & Language sync (changeLanguage) bundled',
    ok: allJs.includes('changeLanguage') && allJs.includes('sync'),
  },
  {
    name: 'Tab visibility, focus & SDK pause/resume auto-pause bundled',
    ok: allJs.includes('visibilitychange') && allJs.includes('setPlatformPaused'),
  },
  {
    name: 'No conflicting direct /sdk.js script tag in GamePush build',
    ok: !/<script[^>]*src="\/sdk\.js"[^>]*>/i.test(html),
  },
];

let failed = 0;
console.log('\n🚀 GamePush SDK Pre-Flight Check (Project #34135):');
for (const c of checks) {
  console.log(`  ${c.ok ? '✅' : '❌'} ${c.name}`);
  if (!c.ok) failed++;
}

if (failed > 0) {
  console.error(`\n❌ GamePush pre-flight failed with ${failed} issue(s).`);
  process.exit(1);
}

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
  console.error('❌ Archive check failed: index.html is not at the root of gamepush-release.zip!');
  process.exit(1);
}

console.log(`\n📦 Built GamePush release archive: gamepush-release.zip`);
console.log(`   Size: ${zipSizeKB} KB (${zipSizeMB} MB)`);
console.log(`   Files in archive (${zipEntries.length}): ${zipEntries.join(', ')}\n`);
