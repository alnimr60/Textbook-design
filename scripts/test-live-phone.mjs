// Phone tests against a live URL (for example the Vercel deployment).
// Uses WebKit with the iPhone 13 profile (390 x 844) and reports errors.
//
// Usage:
//   npm run test:live
//   LIVE_URL=https://example.com npm run test:live
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { webkit, devices } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseUrl = (process.env.LIVE_URL || 'https://textbook-design.vercel.app').replace(/\/$/, '');
const outDir = path.join(root, 'test-results', 'live');
fs.mkdirSync(outDir, { recursive: true });

const results = [];
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const browser = await webkit.launch();
  const context = await browser.newContext({ ...devices['iPhone 13'], ignoreHTTPSErrors: true });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('requestfailed', (req) => {
    const failure = req.failure()?.errorText || 'failed';
    if (!failure.includes('ERR_ABORTED')) failedRequests.push(`${req.method()} ${req.url()} — ${failure}`);
  });

  await page.addInitScript(() => {
    try {
      localStorage.setItem('pixelhint:tour:v1', 'done');
      // Small seeded chapter so the live PDF export step is fast but still has text in several scripts.
      const text = [
        'Chapter 1',
        '',
        'Learning and the Brain',
        '',
        'This short chapter checks that the live site can export a textbook PDF.',
        'It has plain words, numbers like 42, and some script samples.',
        '',
        'Arabic: مرحبا بالعالم',
        '',
        'Hindi: नमस्ते दुनिया',
        '',
        'Chinese: 你好世界',
        '',
        'Emoji: 🎉 📚',
        '',
        'Did you know? Sleep helps the brain remember what you learned.'
      ].join('\n');
      const chapter = {
        id: 'ch-live',
        name: 'Live Chapter',
        doc: {
          rawText: text,
          manualMetadata: {},
          blockOverrides: {},
          blockEdits: {},
          extraBlocks: [],
          pasteHints: [],
          autoDetect: true
        },
        config: {}
      };
      localStorage.setItem(
        'pixelhint:book:v1',
        JSON.stringify({ name: 'Live Book', chapters: [chapter], activeChapterId: 'ch-live' })
      );
    } catch {
      // Ignore storage errors.
    }
  });

  const started = Date.now();
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  let loaded = true;
  try {
    await page.locator('.textbook-page-sheet').first().waitFor({ state: 'visible', timeout: 45_000 });
  } catch {
    loaded = false;
  }
  check('page loads and shows a page sheet', loaded, `${Date.now() - started} ms`);
  await page.screenshot({ path: path.join(outDir, '01-start.png') });
  if (!loaded) throw new Error('App did not show the editor.');

  // Register script: the tour is marked done on first load only.
  const sizes = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    htmlScrollWidth: document.documentElement.scrollWidth,
    htmlClientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth
  }));
  check(
    'layout fits 390 px and does not scroll sideways',
    sizes.innerWidth === 390 &&
      sizes.htmlClientWidth === 390 &&
      sizes.htmlScrollWidth <= 390 &&
      sizes.bodyScrollWidth <= 390,
    JSON.stringify(sizes)
  );

  const bottomNav = page.getByRole('navigation', { name: 'Workspace' });
  const hasPhoneBars =
    (await bottomNav.isVisible().catch(() => false)) &&
    (await page.getByRole('button', { name: 'PDF', exact: true }).isVisible().catch(() => false));
  check('phone bars are visible (bottom nav + PDF button)', hasPhoneBars);

  // Menu drawer: opens, scrolls alone, keeps page still.
  let drawerOk = false;
  let drawerDetail = '';
  try {
    await bottomNav.getByRole('button', { name: 'Outline and document menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Outline and document menu' });
    await drawer.waitFor({ state: 'visible', timeout: 10_000 });
    const scroller = drawer.locator('.ph-drawer-scroll');
    const style = await scroller.evaluate((el) => {
      const c = getComputedStyle(el);
      return { overscrollY: c.getPropertyValue('overscroll-behavior-y'), touchAction: c.touchAction, overflowY: c.overflowY };
    });
    const supports = await page.evaluate(() => CSS.supports('overscroll-behavior', 'contain'));
    const canScroll = await scroller.evaluate((el) => el.scrollHeight > el.clientHeight);
    const panelBox = await drawer.locator('.ph-drawer-panel').boundingBox();
    await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const atBottom = await scroller.evaluate((el) => el.scrollTop);
    if (panelBox) {
      await page.mouse.move(panelBox.x + panelBox.width / 2, panelBox.y + panelBox.height / 2);
      await page.mouse.wheel(0, 600).catch(() => {});
      await page.waitForTimeout(200);
    }
    const pageStill = await page.evaluate(() => window.scrollY === 0 && document.documentElement.scrollTop === 0);
    const scrollerStill = (await scroller.evaluate((el) => el.scrollTop)) === atBottom;
    drawerOk =
      canScroll &&
      atBottom > 0 &&
      pageStill &&
      scrollerStill &&
      style.touchAction === 'pan-y' &&
      style.overflowY === 'auto' &&
      (!supports || (style.overscrollY === 'contain' && (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('overscroll-behavior-y'))) === 'none'));
    drawerDetail = JSON.stringify({ canScroll, style, pageStill, scrollerStill, supportsOverscroll: supports });
    await page.screenshot({ path: path.join(outDir, '02-menu.png') });
    await drawer.getByRole('button', { name: 'Close menu' }).click();
    await drawer.waitFor({ state: 'hidden', timeout: 10_000 });
  } catch (error) {
    drawerDetail = String(error);
  }
  check('menu drawer scrolls alone and keeps the page still', drawerOk, drawerDetail);

  // Design sheet: 16 px controls, quick sets only on Theme.
  let sheetDetail = '';
  let sheetOk = false;
  try {
    await bottomNav.getByRole('button', { name: 'Design', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Design' });
    await sheet.waitFor({ state: 'visible', timeout: 10_000 });
    const quickOnTheme = await sheet.locator('[data-quick-sets]').isVisible();
    const smallControls = await sheet.evaluate((rootEl) => {
      const selector =
        'input:not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="range"]):not([type="file"]), select, textarea';
      return Array.from(rootEl.querySelectorAll(selector))
        .filter((el) => {
          const c = getComputedStyle(el);
          return c.display !== 'none' && c.visibility !== 'hidden';
        })
        .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
        .map((el) => el.outerHTML.slice(0, 80));
    });
    await sheet.getByRole('button', { name: 'Page', exact: true }).click();
    const quickOffTheme = await sheet.locator('[data-quick-sets]').count();
    await page.screenshot({ path: path.join(outDir, '03-design.png') });
    sheetOk = quickOnTheme && quickOffTheme === 0 && smallControls.length === 0;
    sheetDetail = JSON.stringify({ quickOnTheme, quickOffTheme, smallControls });
    await sheet.getByRole('button', { name: 'Close design panel' }).click();
  } catch (error) {
    sheetDetail = String(error);
  }
  check('design sheet uses 16px controls and quick sets only on Theme', sheetOk, sheetDetail);

  // Export options modal.
  let exportDetail = '';
  let exportOk = false;
  try {
    await page.getByRole('button', { name: 'PDF', exact: true }).click();
    await page.getByText('Export options').first().waitFor({ state: 'visible', timeout: 10_000 });
    exportOk = true;
    await page.screenshot({ path: path.join(outDir, '04-export-options.png') });
    await page.getByRole('button', { name: 'Close', exact: true }).click();
  } catch (error) {
    exportDetail = String(error);
  }
  check('PDF button opens export options', exportOk, exportDetail);

  // Full PDF export on the live site (fonts included).
  let pdfDetail = '';
  let pdfOk = false;
  try {
    await page.getByRole('button', { name: 'PDF', exact: true }).click();
    await page.getByText('Export options').first().waitFor({ state: 'visible', timeout: 10_000 });
    const exportStarted = Date.now();
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    // The progress panel with Cancel shows while the export runs.
    await page.getByTestId('export-progress').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
    await page.getByText('PDF Ready!').first().waitFor({ state: 'visible', timeout: 180_000 });
    const exportMs = Date.now() - exportStarted;
    await page.getByRole('button', { name: /Preview PDF/ }).click();
    const iframe = page.locator('iframe[src^="blob:"]').first();
    await iframe.waitFor({ state: 'visible', timeout: 15_000 });
    const output = await page.evaluate(async () => {
      const frame = document.querySelector('iframe[src^="blob:"]');
      const src = frame?.getAttribute('src') || '';
      const response = await fetch(src);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const header = new TextDecoder().decode(bytes.slice(0, 5));
      return { kb: Math.round(bytes.length / 1024), header, headerOk: header === '%PDF-' };
    });
    const warnings = await page.locator('[data-testid="pdf-warnings"]').count();
    await page.screenshot({ path: path.join(outDir, '05-pdf-ready.png') });
    await page.getByRole('button', { name: /Hide preview/ }).click();
    pdfOk = output.headerOk && output.kb > 5 && warnings === 0;
    pdfDetail = JSON.stringify({ exportMs, ...output, warnings });
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByText('PDF Ready!').first().waitFor({ state: 'hidden', timeout: 10_000 });
  } catch (error) {
    pdfDetail = String(error);
    pdfOk = false;
  }
  check('PDF export on the live site gives a valid PDF file', pdfOk, pdfDetail);

  // Service worker registration and offline start.
  let swInfo = { supported: true, controlled: false, scriptUrl: null };
  try {
    swInfo = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false, controlled: false, scriptUrl: null };
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 15_000))
      ]);
      if (!registration) return { supported: true, controlled: Boolean(navigator.serviceWorker.controller), scriptUrl: null };
      return {
        supported: true,
        controlled: Boolean(navigator.serviceWorker.controller),
        scriptUrl: registration.active?.scriptURL || registration.waiting?.scriptURL || registration.installing?.scriptURL || null
      };
    });
  } catch (error) {
    swInfo = { error: String(error) };
  }
  check('service worker registers', Boolean(swInfo.scriptUrl && swInfo.scriptUrl.includes('/sw.js')), JSON.stringify(swInfo));

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.textbook-page-sheet').first().waitFor({ state: 'visible', timeout: 30_000 });
  const controlledAfterReload = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
  check('service worker controls the page after one reload', controlledAfterReload);

  let offlineOk = false;
  let offlineDetail = '';
  if (controlledAfterReload) {
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.locator('.textbook-page-sheet').first().waitFor({ state: 'visible', timeout: 30_000 });
      offlineOk =       await page.getByRole('button', { name: 'PDF', exact: true }).isVisible();
      await page.screenshot({ path: path.join(outDir, '06-offline.png') });
    } catch (error) {
      offlineDetail = String(error);
    } finally {
      await context.setOffline(false);
    }
  }
  check('app opens offline after the first online load', offlineOk, offlineDetail);

  // The manifest is in the app shell: an offline start must not fail to load it.
  const manifestErrors = [...consoleErrors, ...failedRequests].filter((text) =>
    text.includes('manifest.webmanifest')
  );
  check('manifest loads offline without a request error', manifestErrors.length === 0, manifestErrors.join('; '));

  // Server routes the app needs: health, preview font CSS and PDF font files.
  try {
    const health = await fetch(`${baseUrl}/api/health`);
    check('api/health answers 200', health.ok, String(health.status));
  } catch (error) {
    check('api/health answers 200', false, String(error));
  }
  try {
    const cssResp = await fetch(`${baseUrl}/api/fonts.css`);
    const css = cssResp.ok ? await cssResp.text() : '';
    check('api/fonts.css answers with @font-face rules', cssResp.ok && css.includes('@font-face'), `status ${cssResp.status}, ${css.length} chars`);
  } catch (error) {
    check('api/fonts.css answers with @font-face rules', false, String(error));
  }
  try {
    const ttfResp = await fetch(`${baseUrl}/api/font-ttf?family=Newsreader&weight=400&italic=0`);
    const ttf = ttfResp.ok ? new Uint8Array(await ttfResp.arrayBuffer()) : new Uint8Array();
    // TrueType files start with 00 01 00 00, 'true' or 'OTTO'.
    const magic = ttf.length > 4 ? String.fromCharCode(ttf[0], ttf[1], ttf[2], ttf[3]) : '';
    const validHeader = ttf[0] === 0 && ttf[1] === 1 && ttf[2] === 0 && ttf[3] === 0;
    const isFont = validHeader || magic === 'true' || magic === 'OTTO';
    check('api/font-ttf returns a font file', ttfResp.ok && isFont && ttf.length > 10000, `status ${ttfResp.status}, ${ttf.length} bytes`);
  } catch (error) {
    check('api/font-ttf returns a font file', false, String(error));
  }

  await browser.close();

  console.log('');
  console.log(`Failures in console: ${consoleErrors.length}`);
  for (const text of consoleErrors.slice(0, 10)) console.log(`  - ${text.slice(0, 200)}`);
  console.log(`Page errors: ${pageErrors.length}`);
  for (const text of pageErrors.slice(0, 10)) console.log(`  - ${text.slice(0, 200)}`);
  console.log(`Failed requests: ${failedRequests.length}`);
  for (const text of failedRequests.slice(0, 10)) console.log(`  - ${text.slice(0, 200)}`);

  const report = { url: baseUrl, date: new Date().toISOString(), results, consoleErrors, pageErrors, failedRequests };
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  const failed = results.filter((r) => !r.ok);
  console.log('');
  console.log(`Live phone test: ${results.length - failed.length}/${results.length} passed. Screenshots: ${path.relative(root, outDir)}`);
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => {
  console.error('Live phone test stopped:', error);
  process.exit(1);
});
