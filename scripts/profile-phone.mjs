// Phone profile of load, preview scroll and large PDF export (step 5 of the phone plan).
// Runs the production build in Chrome with a phone view and 4x slower CPU.
// Reports time, main-thread long tasks (blocked time) and JS heap peak.
// Does not fail on slow numbers; it fails only when a step breaks.
//
// Usage: npm run profile:phone   (or set PROFILE_REPEAT, PROFILE_CPU, PROFILE_PORT)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PROFILE_PORT) || 3130;
const url = `http://127.0.0.1:${PORT}/`;
const serverFile = path.join(root, 'dist', 'server.cjs');
const reportFile = path.join(root, 'test-results', 'profile-phone.json');
const CPU_RATE = Number(process.env.PROFILE_CPU) || 4;
const REPEAT = Math.max(1, Number(process.env.PROFILE_REPEAT) || 2);
const SOURCE_DOC = path.join(root, 'test-docs', 'autism-adhd-lesson.txt');

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate));
}

async function waitForServer(timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const resp = await fetch(`${url}api/health`);
      if (resp.ok) return true;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

if (!fs.existsSync(serverFile)) {
  console.error('Missing dist/server.cjs. Run "npm run build" first.');
  process.exit(1);
}
if (!fs.existsSync(SOURCE_DOC)) {
  console.error(`Missing source document: ${SOURCE_DOC}`);
  process.exit(1);
}

const sourceText = fs.readFileSync(SOURCE_DOC, 'utf8');
const rawText = Array.from({ length: REPEAT }, () => sourceText).join('\n\n');
const wordCount = rawText.trim().split(/\s+/).length;

let server;
let browser;
let heapTimer = null;
let exitCode = 0;

try {
  server = spawn(process.execPath, [serverFile], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'production' },
    stdio: 'ignore'
  });
  if (!(await waitForServer())) throw new Error(`Server did not start on ${url}`);

  const chromePath = findChrome();
  if (!chromePath) throw new Error('No Chrome or Edge browser found. Set CHROME_PATH.');
  browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--enable-precise-memory-info']
  });

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    acceptDownloads: false
  });
  const page = await context.newPage();
  page.setDefaultTimeout(600_000);

  // Count main-thread long tasks (> 50 ms) before the app starts.
  await page.addInitScript(() => {
    const state = { longTasks: [], exportProgress: [] };
    window.__profile = state;
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          state.longTasks.push({ start: entry.startTime, duration: entry.duration });
        }
      });
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      // Engine does not support longtask entries.
    }
  });
  await page.addInitScript(
    ({ text }) => {
      try {
        localStorage.setItem('pixelhint:tour:v1', 'done');
        const config = {};
        const doc = {
          rawText: text,
          manualMetadata: {},
          blockOverrides: {},
          blockEdits: {},
          extraBlocks: [],
          pasteHints: [],
          autoDetect: true
        };
        const chapter = { id: 'ch-profile', name: 'Profile Chapter', doc, config };
        localStorage.setItem(
          'pixelhint:book:v1',
          JSON.stringify({
            name: 'Profile Book',
            chapters: [chapter],
            activeChapterId: 'ch-profile'
          })
        );
      } catch {
        // Ignore storage errors.
      }
    },
    { text: rawText }
  );

  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });

  const longTasks = () => page.evaluate(() => window.__profile?.longTasks ?? []);
  const resetLongTasks = () =>
    page.evaluate(() => {
      if (window.__profile) window.__profile.longTasks = [];
    });
  const summarizeTasks = (tasks) => ({
    count: tasks.length,
    totalMs: Math.round(tasks.reduce((sum, t) => sum + t.duration, 0)),
    maxMs: Math.round(tasks.reduce((max, t) => Math.max(max, t.duration), 0))
  });
  const heapMb = () =>
    page.evaluate(() =>
      performance.memory ? Math.round((performance.memory.usedJSHeapSize / 1048576) * 10) / 10 : null
    );

  // Phase 1: first load (parse, paginate, render preview).
  const loadStart = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.locator('.textbook-page-sheet').first().waitFor({ state: 'visible' });
  const loadMs = Date.now() - loadStart;
  const loadTasks = summarizeTasks(await longTasks());
  const sheetCounts = await page.evaluate(() => {
    const sheets = Array.from(document.querySelectorAll('.textbook-page-sheet'));
    const staging = sheets.filter((el) => el.closest('#staging-textbook-sheet')).length;
    return { preview: sheets.length - staging, staging };
  });
  const sheetCount = sheetCounts;
  const heapAfterLoad = await heapMb();
  const loadResources = await page.evaluate(() =>
    performance.getEntriesByType('resource').reduce(
      (sum, entry) => {
        const size = entry.transferSize || 0;
        return { count: sum.count + 1, transferKb: sum.transferKb + size / 1024 };
      },
      { count: 0, transferKb: 0 }
    )
  );
  loadResources.transferKb = Math.round(loadResources.transferKb);

  // Phase 2: preview scroll over the document.
  await resetLongTasks();
  const scroll = await page.evaluate(async () => {
    const gaps = [];
    let last = performance.now();
    let running = true;
    const tick = (now) => {
      gaps.push(now - last);
      last = now;
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    const doc = document.scrollingElement || document.documentElement;
    const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
    const steps = 30;
    const stepDelay = 50;
    const start = performance.now();
    for (let i = 1; i <= steps && running; i++) {
      window.scrollTo(0, (maxScroll * i) / steps);
      await new Promise((resolve) => setTimeout(resolve, stepDelay));
    }
    running = false;
    const durationMs = performance.now() - start;
    gaps.sort((a, b) => a - b);
    const p95 = gaps[Math.floor(gaps.length * 0.95)] || 0;
    const max = gaps[gaps.length - 1] || 0;
    return {
      scrollHeight: doc.scrollHeight,
      frames: gaps.length,
      durationMs: Math.round(durationMs),
      frameGapP95Ms: Math.round(p95),
      frameGapMaxMs: Math.round(max)
    };
  });
  const scrollTasks = summarizeTasks(await longTasks());

  // Phase 3: PDF export of the large document.
  await page.evaluate(() => window.scrollTo(0, 0));
  await resetLongTasks();
  await page.getByRole('button', { name: 'PDF', exact: true }).click();
  await page.getByText('Export options').first().waitFor({ state: 'visible' });

  let peakHeap = (await heapMb()) || 0;
  heapTimer = setInterval(async () => {
    try {
      const value = await heapMb();
      if (typeof value === 'number' && value > peakHeap) peakHeap = value;
    } catch {
      // Page is busy or closed.
    }
  }, 500);

  // Record the export progress message (shown as the PDF button title) over time.
  await page.evaluate(() => {
    if (!window.__profile) return;
    window.__profile.exportProgress = [];
    const findTitle = () => {
      const button = Array.from(document.querySelectorAll('button')).find(
        (b) => (b.textContent || '').trim() === 'PDF'
      );
      return button?.getAttribute('title') || '';
    };
    window.__progressPoll = window.setInterval(() => {
      const message = findTitle();
      const list = window.__profile.exportProgress;
      if (!list.length || list[list.length - 1].message !== message) {
        list.push({ t: performance.now(), message });
      }
    }, 100);
  });

  const exportStart = Date.now();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByText('PDF Ready!').first().waitFor({ state: 'visible' });
  const exportMs = Date.now() - exportStart;
  clearInterval(heapTimer);
  heapTimer = null;
  await page.evaluate(() => window.clearInterval(window.__progressPoll));

  const exportTaskList = await longTasks();
  // Output check: open the PDF preview and read the blob header and size.
  await page.getByRole('button', { name: /Preview PDF/ }).click();
  const iframe = page.locator('iframe[src^="blob:"]').first();
  await iframe.waitFor({ state: 'visible' });
  const output = await page.evaluate(async () => {
    const frame = document.querySelector('iframe[src^="blob:"]');
    const src = frame?.getAttribute('src') || '';
    const response = await fetch(src);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    return { kb: Math.round(bytes.length / 1024), header, headerOk: header === '%PDF-' };
  });
  const warningCount = await page.locator('[data-testid="pdf-warnings"]').count();
  await page.getByRole('button', { name: /Hide preview/ }).click();

  const exportTasks = summarizeTasks(exportTaskList);
  const progressTimeline = await page.evaluate(() => window.__profile?.exportProgress ?? []);
  const byPhase = new Map();
  for (const task of exportTaskList) {
    let message = '(before first progress message)';
    for (const entry of progressTimeline) {
      if (entry.t <= task.start) message = entry.message;
      else break;
    }
    const label = message
      .replace(/page \d+ of \d+/i, 'page N of M')
      .replace(/page \d+/i, 'page N')
      .replace(/\d+%/g, 'n%')
      .trim();
    const row = byPhase.get(label) || { tasks: 0, totalMs: 0, maxMs: 0 };
    row.tasks += 1;
    row.totalMs += task.duration;
    row.maxMs = Math.max(row.maxMs, task.duration);
    byPhase.set(label, row);
  }
  const exportPhases = Array.from(byPhase.entries()).map(([phase, row]) => ({
    phase,
    tasks: row.tasks,
    totalMs: Math.round(row.totalMs),
    maxMs: Math.round(row.maxMs)
  }));
  const modalText = await page.getByRole('button', { name: /Download/ }).first().innerText();
  const pagesMatch = modalText.match(/\(([^()]+)\)\s*$/);
  const pageInfo = await page.evaluate(() => {
    const text = document.body.innerText;
    const match = text.match(/(\d+)\s+Pages?/);
    return match ? Number(match[1]) : null;
  });
  const finalHeap = await heapMb();
  if (typeof finalHeap === 'number' && finalHeap > peakHeap) peakHeap = finalHeap;

  const result = {
    date: new Date().toISOString(),
    profile: {
      document: path.basename(SOURCE_DOC),
      repeat: REPEAT,
      words: wordCount,
      rawKb: Math.round(Buffer.byteLength(rawText) / 1024),
      cpuThrottle: CPU_RATE,
      viewport: '390x844, DPR 3',
      engine: 'Chromium (system Chrome, phone emulation)'
    },
    load: {
      ms: loadMs,
      longTasks: loadTasks,
      previewSheets: sheetCount,
      transferredKb: loadResources.transferKb,
      requests: loadResources.count,
      jsHeapMb: heapAfterLoad
    },
    previewScroll: {
      ...scroll,
      longTasks: scrollTasks
    },
    exportPdf: {
      ms: exportMs,
      longTasks: exportTasks,
      longTasksByProgress: exportPhases,
      peakJsHeapMb: peakHeap,
      pages: pageInfo,
      filenameShown: pagesMatch ? pagesMatch[1] : null,
      output,
      warnings: warningCount
    }
  };
  if (!output.headerOk) throw new Error(`Exported PDF has a bad header (${output.header}).`);

  fs.mkdirSync(path.dirname(reportFile), { recursive: true });
  fs.writeFileSync(reportFile, JSON.stringify(result, null, 2));

  console.log('Phone profile (production build, Chromium phone view 390 x 844, CPU x' + CPU_RATE + ')');
  console.log(`  Document: ${result.profile.document} x${REPEAT} = ${wordCount} words, ${result.profile.rawKb} kB text`);
  console.log(`  Load: ${loadMs} ms, ${loadTasks.count} long tasks (${loadTasks.totalMs} ms total, max ${loadTasks.maxMs} ms), ${sheetCount.preview} preview sheets + ${sheetCount.staging} staging sheets, ${loadResources.transferKb} kB transferred, heap ${heapAfterLoad} MB`);
  console.log(`  Preview scroll: ${scroll.frames} frames over ${scroll.durationMs} ms, frame gap p95 ${scroll.frameGapP95Ms} ms, max ${scroll.frameGapMaxMs} ms, long tasks ${scrollTasks.count} (${scrollTasks.totalMs} ms, max ${scrollTasks.maxMs} ms)`);
  console.log(`  PDF export: ${exportMs} ms, ${pageInfo ?? '?'} pages, ${output.kb} kB PDF (header ${output.headerOk ? 'ok' : 'bad'}), ${warningCount} warning(s), ${exportTasks.count} long tasks (${exportTasks.totalMs} ms total, max ${exportTasks.maxMs} ms), peak heap ${peakHeap} MB`);
  for (const row of exportPhases.sort((a, b) => b.totalMs - a.totalMs)) {
    console.log(`    blocked during "${row.phase}": ${row.totalMs} ms in ${row.tasks} tasks, max ${row.maxMs} ms`);
  }
  console.log(`  Report: ${path.relative(root, reportFile)}`);
} catch (error) {
  console.error('Phone profile failed:', error instanceof Error ? error.message : error);
  exitCode = 1;
} finally {
  if (heapTimer) clearInterval(heapTimer);
  if (browser) {
    try {
      await browser.close();
    } catch {
      // Browser already closed.
    }
  }
  if (server) server.kill();
}

process.exit(exitCode);
