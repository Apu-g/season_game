#!/usr/bin/env node
/**
 * Headed visual QA: open the app on the real GPU at 540x960, optionally run a JS
 * snippet against the debug API, wait, then save a screenshot and a JSON report.
 *
 * Usage: node tools/qa.mjs --url http://127.0.0.1:4173 --out docs/proof/p3-run.png
 *        [--eval "window.__SEASON_JOURNEY__.game.jumpToDestination(true)"] [--wait 1200]
 *        [--warmup 600]
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argValue = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback;
};

const url = argValue('--url', 'http://127.0.0.1:4173');
const out = path.resolve(root, argValue('--out', 'docs/proof/qa.png'));
const evalCode = argValue('--eval', '');
const waitMs = Number(argValue('--wait', '1200'));
const warmupMs = Number(argValue('--warmup', '500'));
const reportPath = argValue('--report', out.replace(/\.png$/i, '-report.json'));
const fullPage = args.includes('--full');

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
  hasTouch: false,
});

const page = await context.newPage();
const consoleErrors = [];
const consoleWarnings = [];
const pageErrors = [];
const failedRequests = [];

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
  else if (message.type() === 'warning') consoleWarnings.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('requestfailed', (request) => {
  failedRequests.push(`${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'failed'}`);
});

let report;
try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => document.documentElement.dataset.sceneReady === 'true', undefined, {
    timeout: 90_000,
  });
  await page.waitForTimeout(warmupMs);

  if (evalCode) {
    await page.evaluate((code) => {
      // eslint-disable-next-line no-new-func
      return Promise.resolve(new Function(code)());
    }, evalCode);
  }
  await page.waitForTimeout(waitMs);
  if (!fullPage) await page.screenshot({ path: out });
  else await page.screenshot({ path: out, fullPage: true });

  report = await page.evaluate(() => {
    const app = window.__SEASON_JOURNEY__;
    if (!app) return { error: 'window.__SEASON_JOURNEY__ is missing' };
    const canvas = document.querySelector('canvas.webgl');
    const rect = canvas?.getBoundingClientRect();
    return {
      phase: app.phase,
      title: document.title,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      canvasCssSize: rect ? { width: rect.width, height: rect.height } : null,
      sceneReady: document.documentElement.dataset.sceneReady,
      state: app.game.getState(),
      stats: app.game.getStats(),
      appMode: document.getElementById('app')?.dataset.mode ?? null,
      hud: {
        date: document.getElementById('hud-date')?.textContent ?? null,
        sub: document.getElementById('hud-sub')?.textContent ?? null,
        collected: document.getElementById('hud-collected')?.textContent ?? null,
        biome: document.getElementById('hud-biome')?.textContent ?? null,
        progress: document.getElementById('hud-progress')?.getAttribute('aria-valuenow') ?? null,
        arrivedVisible: !document.getElementById('arrived-pill')?.hidden,
        treeVisible: !document.getElementById('tree-card')?.hidden,
        visibleTags: [...document.querySelectorAll('.tag-chip.is-visible')].map((el) => el.textContent?.trim()),
      },
    };
  });
  report = {
    ...report,
    checkedAt: new Date().toISOString(),
    browser: await browser.version(),
    url,
    screenshot: path.relative(root, out),
    consoleErrors,
    consoleWarnings: consoleWarnings.slice(0, 20),
    pageErrors,
    failedRequests,
  };
  await writeFile(path.resolve(root, reportPath), `${JSON.stringify(report, null, 2)}\n`);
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
  console.error('QA FAILED.');
  process.exit(1);
}
console.log(`QA passed. Screenshot: ${path.relative(root, out)}`);
