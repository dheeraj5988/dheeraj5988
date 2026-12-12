// Builds the offline demo and packs it into ONE self-contained HTML file that can be shared on WhatsApp
// and opened directly in Chrome (no server, no internet needed except for map tiles).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outFile = path.resolve(root, process.argv[2] || '../driver-app-plan/DriveSaathi-Demo-App.html');

execFileSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '-c', 'vite.demo.config.js'], { cwd: root, stdio: 'inherit' });

const dist = path.join(root, 'dist-demo');
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const read = (ref) => fs.readFileSync(path.join(dist, ref.replace(/^\.?\//, '')), 'utf8');

html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_m, href) => `<style>\n${read(href)}\n</style>`);
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_m, src) =>
  `<script type="module">\n${read(src).replace(/<\/script/gi, '<\\/script')}\n</script>`);
// No service worker / manifest for a file:// page; embed the icon.
const icon = fs.readFileSync(path.join(root, 'web/public/icon.svg'), 'utf8');
html = html
  .replace(/\s*<link rel="manifest"[^>]*>/, '')
  .replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '')
  .replace(/<link rel="icon"[^>]*>/, `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(icon)}" />`)
  .replace('<title>DriveSaathi</title>', '<title>DriveSaathi — डेमो ऐप</title>');

if (/(src|href)="\.?\/?assets\//.test(html)) throw new Error('Some assets were not inlined');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, html);
fs.rmSync(dist, { recursive: true, force: true });
console.log(`✓ ${path.relative(process.cwd(), outFile)} (${(fs.statSync(outFile).size / 1024 / 1024).toFixed(2)} MB)`);
