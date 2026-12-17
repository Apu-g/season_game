#!/usr/bin/env node
/**
 * P0 gate: open the built app in headed Chromium on the real GPU,
 * collect console errors and WebGL renderer info, and save a 540x960 screenshot.
 *
 * Usage: node tools/qa_p0.mjs [--url http://127.0.0.1:4173] [--out docs/proof/p0.png]
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argValue = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const url = argValue('--url', 'http://127.0.0.1:4173');
const out = path.resolve(root, argValue('--out', 'docs/proof/p0.png'));
const reportPath = out.replace(/\.png$/i, '-report.json');

await mkdir(path.dirname(out), { recursive: true });

const browser = await chromium.launch({
  headless: false,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=gl',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--force-device-scale-factor=1',
  ],
});

const context = await browser.newContext({
  viewport: { width: 540, height: 960 },
  deviceScaleFactor: 1,
  colorScheme: 'dark',
  locale: 'en-GB',
});

const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('requestfailed', (request) => {
  failedRequests.push(`${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'failed'}`);
});

let report;
try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 45_000 });
  await page.waitForFunction(
    () => document.documentElement.dataset.sceneReady === 'true',
    undefined,
    { timeout: 20_000 },
  );
  // Let a few frames render so renderer.info is settled.
  await page.waitForTimeout(800);
  await page.screenshot({ path: out });

  report = await page.evaluate(() => {
    const app = window.__SEASON_JOURNEY__;
    if (!app) return { error: 'window.__SEASON_JOURNEY__ is missing' };
    const canvas = document.querySelector('canvas.webgl');
    const rect = canvas?.getBoundingClientRect();
    return {
      phase: app.phase,
      title: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      devicePixelRatio: window.devicePixelRatio,
      canvasCssSize: rect ? { width: rect.width, height: rect.height } : null,
      sceneReady: document.documentElement.dataset.sceneReady,
      status: document.querySelector('#boot-status-text')?.textContent ?? null,
      stats: app.game.getStats(),
    };
  });
  report = {
    ...report,
    checkedAt: new Date().toISOString(),
    browser: await browser.version(),
    url,
    screenshot: path.relative(root, out),
    consoleErrors,
    pageErrors,
    failedRequests,
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}

if (
  report?.error ||
  consoleErrors.length > 0 ||
  pageErrors.length > 0 ||
  failedRequests.length > 0 ||
  report?.sceneReady !== 'true'
) {
  console.error('P0 gate FAILED.');
  process.exit(1);
}

console.log(`P0 gate passed. Screenshot: ${path.relative(root, out)}`);
