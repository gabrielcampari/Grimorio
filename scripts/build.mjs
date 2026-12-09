import sharp from 'sharp';
import { readFile, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const icon = await readFile(new URL('../public/icon.svg', import.meta.url));
for (const size of [180, 192, 512]) await sharp(icon).resize(size, size).png().toFile(fileURLToPath(new URL(`../public/icon-${size}.png`, import.meta.url)));
const manifest = JSON.parse(await readFile(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
for (const entry of manifest.icons) await access(new URL('../public' + entry.src, import.meta.url));
for (const script of ['public/app.js', 'public/list-transfer.js', 'public/selection-gesture.js', 'server/bulk.js', 'server/import-routes.js', 'public/sw.js', 'server/index.js', 'api/index.js']) execFileSync(process.execPath, ['--check', script], { stdio: 'inherit' });
console.log('Build concluído: aplicação, API e ícones PWA prontos.');
