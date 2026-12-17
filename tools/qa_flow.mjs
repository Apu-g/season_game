#!/usr/bin/env node
/**
 * End-to-end loop check in headed Chromium at 540x960:
 * date -> season, reminders add/edit/delete + persistence, skip -> destination,
 * look-around clamp, pause, sheets. Writes docs/proof/flow-report.json and screenshots.
 *
 * Usage: node tools/qa_flow.mjs [--url http://127.0.0.1:4173]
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
const proofDir = path.join(root, 'docs/proof');
await mkdir(proofDir, { recursive: true });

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
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('pageerror', (e) => pageErrors.push(String(e)));

const checks = [];
const check = (name, pass, detail = '') => {
  checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
const state = () => page.evaluate(() => window.__SEASON_JOURNEY__.game.getState());
const text = (selector) => page.locator(selector).innerText();

let report;
try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => document.documentElement.dataset.sceneReady === 'true', undefined, {
    timeout: 90_000,
  });
  await page.waitForTimeout(700);

  // 1. default date -> winter
  let s = await state();
  check('default date is 2027-12-31', s.date === '2027-12-31', s.date);
  check('31 Dec 2027 maps to winter', s.season === 'winter', s.season);
  check('header shows Fri, 31 Dec 2027', (await text('#hud-date')) === 'Fri, 31 Dec 2027', await text('#hud-date'));
  check('sub shows 0 reminders · winter', (await text('#hud-sub')) === '0 reminders · winter', await text('#hud-sub'));

  // 2. date sheet -> autumn
  await page.click('#btn-back');
  await page.waitForSelector('#sheet-date:not([hidden])');
  await page.screenshot({ path: path.join(proofDir, 'flow-date.png') });
  await page.click('#quick-dates [data-date="2027-10-15"]');
  await page.waitForFunction(
    () => {
      const st = window.__SEASON_JOURNEY__.game.getState();
      return st.season === 'autumn' && st.mode === 'run';
    },
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForTimeout(900);
  s = await state();
  check('quick date switches to autumn', s.season === 'autumn' && s.date === '2027-10-15', `${s.date} ${s.season}`);
  check('header updates to Fri, 15 Oct 2027', (await text('#hud-date')) === 'Fri, 15 Oct 2027', await text('#hud-date'));
  check('biome updates to Autumn Forest', (await text('#hud-biome')) === 'Autumn Forest', await text('#hud-biome'));

  // 3. reminders CRUD
  await page.click('#btn-agenda');
  await page.waitForSelector('#sheet-agenda:not([hidden])');
  await page.fill('#reminder-input', 'Call Mom');
  await page.press('#reminder-input', 'Enter');
  await page.fill('#reminder-input', 'Book winter flights');
  await page.press('#reminder-input', 'Enter');
  await page.waitForTimeout(150);
  check('two reminders listed', (await page.locator('.reminder-item').count()) === 2, String(await page.locator('.reminder-item').count()));
  check('HUD sub shows 2 reminders · autumn', (await text('#hud-sub')) === '2 reminders · autumn', await text('#hud-sub'));

  // edit first
  await page.locator('.reminder-item').first().locator('[data-action="edit"]').click();
  await page.fill('.reminder-edit input', 'Call Mom at 6');
  await page.locator('.reminder-edit button[type="submit"]').click();
  await page.waitForTimeout(150);
  check('reminder edit saved', (await page.locator('.reminder-item').first().innerText()).includes('Call Mom at 6'), await page.locator('.reminder-item').first().innerText());

  // delete second
  await page.locator('.reminder-item').nth(1).locator('[data-action="delete"]').click();
  await page.waitForTimeout(150);
  check('reminder delete works', (await page.locator('.reminder-item').count()) === 1, String(await page.locator('.reminder-item').count()));
  check('HUD sub shows 1 reminder · autumn', (await text('#hud-sub')) === '1 reminder · autumn', await text('#hud-sub'));
  await page.screenshot({ path: path.join(proofDir, 'flow-agenda.png') });

  // persistence across reload: default date is winter again, autumn keeps its reminder
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.sceneReady === 'true', undefined, { timeout: 90_000 });
  await page.waitForTimeout(500);
  check('reload returns to default winter date', (await state()).season === 'winter', (await state()).season);
  await page.click('#btn-back');
  await page.waitForSelector('#sheet-date:not([hidden])');
  await page.click('#quick-dates [data-date="2027-10-15"]');
  await page.waitForFunction(
    () => {
      const st = window.__SEASON_JOURNEY__.game.getState();
      return st.season === 'autumn' && st.mode === 'run';
    },
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForTimeout(600);
  check('reminder persists after reload', (await text('#hud-sub')) === '1 reminder · autumn', await text('#hud-sub'));

  // 4. pause toggle
  await page.click('#btn-pause');
  check('pause button pauses', (await state()).paused === true);
  check('pause label becomes Resume', (await text('#btn-pause-label')) === 'Resume', await text('#btn-pause-label'));
  await page.click('#btn-pause');
  check('pause button resumes', (await state()).paused === false);

  // 5. skip -> destination
  await page.click('#btn-skip');
  await page.waitForFunction(() => window.__SEASON_JOURNEY__.game.getState().mode === 'dest', undefined, { timeout: 15_000 });
  await page.waitForTimeout(2200);
  s = await state();
  check('skip arrives at destination', s.mode === 'dest' && s.progress === 1, `${s.mode} ${s.progress}`);
  check('arrived pill visible', await page.locator('#arrived-pill').isVisible());
  check('Date Tree card visible', await page.locator('#tree-card').isVisible());
  check('run card hidden at destination', !(await page.locator('#run-card').isVisible()));
  const tags = await page.locator('.tag-chip.is-visible').allInnerTexts();
  check('four hanging tags visible', tags.length === 4, tags.join(' | '));
  check('Goals tag uses next year', tags.some((t) => t.includes('Goals 2028')), tags.join(' | '));
  check('tree card shows 1 reminder', (await text('#tree-count')) === '1 reminder', await text('#tree-count'));

  // 6. look around + clamp
  await page.click('#btn-look');
  check('Look Around toggles on', (await state()).lookActive === true);
  const box = await page.locator('#scene').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 160, cy - 40, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  s = await state();
  check('drag orbits the camera', Math.abs(s.lookYawDeg) > 5, `yaw ${s.lookYawDeg}, pitch ${s.lookPitchDeg}`);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 2000, cy + 2000, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  s = await state();
  check('yaw clamps within ±110°', Math.abs(s.lookYawDeg) <= 110.01, `yaw ${s.lookYawDeg}`);
  check('pitch clamps within -10..35°', s.lookPitchDeg >= -10.01 && s.lookPitchDeg <= 35.01, `pitch ${s.lookPitchDeg}`);
  await page.screenshot({ path: path.join(proofDir, 'flow-look.png') });
  await page.click('#btn-look');
  check('Look Around toggles off and resets', (await state()).lookActive === false && (await state()).lookYawDeg === 0);

  // 7. menu sheet + quality
  await page.click('#btn-menu');
  await page.waitForSelector('#sheet-menu:not([hidden])');
  await page.screenshot({ path: path.join(proofDir, 'flow-menu.png') });
  await page.click('#quality-select [data-quality="high"]');
  await page.waitForTimeout(300);
  check('quality setting switches to high', (await state()).qualitySetting === 'high', (await state()).qualitySetting);
  await page.click('#quality-select [data-quality="auto"]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape closes the sheet', !(await page.locator('#sheet-menu').isVisible()));

  report = {
    checkedAt: new Date().toISOString(),
    url,
    checks,
    passed: checks.filter((c) => c.pass).length,
    failed: checks.filter((c) => !c.pass).length,
    consoleErrors,
    pageErrors,
  };
} catch (error) {
  report = {
    checkedAt: new Date().toISOString(),
    url,
    checks,
    error: String(error),
    consoleErrors,
    pageErrors,
  };
} finally {
  await browser.close();
}

await writeFile(path.join(proofDir, 'flow-report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ passed: report.passed, failed: report.failed, error: report.error, consoleErrors, pageErrors }, null, 2));
if (report.error || report.failed > 0 || consoleErrors.length > 0 || pageErrors.length > 0) {
  console.error('Flow check FAILED.');
  process.exit(1);
}
console.log('Flow check passed.');
