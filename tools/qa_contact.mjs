#!/usr/bin/env node
/**
 * P2 gate: render the asset contact sheet in headed Chromium on the real GPU,
 * save docs/proof/p2-contact-sheet.png and a triangle/size table (docs/proof/p2-assets.json).
 *
 * Usage: node tools/qa_contact.mjs [--url http://127.0.0.1:5173]
 */
import { chromium } from 'playwright';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argValue = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const base = argValue('--url', 'http://127.0.0.1:5173');
const out = path.resolve(root, 'docs/proof/p2-contact-sheet.png');
const tablePath = path.resolve(root, 'docs/proof/p2-assets.json');

await mkdir(path.dirname(out), { recursive: true });

const browser = await chromium.launch({
  headless: false,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=gl',
    '--force-device-scale-factor=1',
  ],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1120 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

let results = [];
try {
  await page.goto(`${base}/tools/contact-sheet.html`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => window.__CONTACT_READY__ === true, undefined, { timeout: 120_000 });
  await page.waitForTimeout(400);
  await page.locator('#sheet').screenshot({ path: out });
  results = await page.evaluate(() => window.__CONTACT__.results);
} finally {
  await browser.close();
}

// Merge file sizes from disk.
const rows = [];
for (const item of results) {
  let bytes = null;
  if (item.url) {
    try {
      bytes = (await stat(path.join(root, 'public', item.url))).size;
    } catch {
      bytes = null;
    }
  }
  rows.push({ ...item, bytes });
}

const table = {
  checkedAt: new Date().toISOString(),
  screenshot: path.relative(root, out),
  errors,
  assets: rows,
};
await writeFile(tablePath, `${JSON.stringify(table, null, 2)}\n`);
console.log(JSON.stringify(table, null, 2));

if (errors.length > 0 || rows.some((r) => r.error)) {
  console.error('Contact sheet FAILED.');
  process.exit(1);
}
console.log(`Contact sheet saved: ${path.relative(root, out)}`);
