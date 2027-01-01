// Mobile Lighthouse check for the production build.
// Starts the built server on a test port, runs Lighthouse with a phone profile
// (390 x 844, mobile network) and fails when a category falls below its limit.
//
// Usage: npm run lighthouse:mobile
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.LIGHTHOUSE_PORT) || 3120;
const url = `http://127.0.0.1:${PORT}/`;
const serverFile = path.join(root, 'dist', 'server.cjs');
const reportFile = path.join(root, 'test-results', 'lighthouse-mobile.json');

// Minimum category scores (0 to 1). Change with env vars if a run needs another limit.
const LIMITS = {
  performance: Number(process.env.LH_MIN_PERFORMANCE || 0.6),
  accessibility: Number(process.env.LH_MIN_ACCESSIBILITY || 0.9),
  'best-practices': Number(process.env.LH_MIN_BEST_PRACTICES || 0.9),
  seo: Number(process.env.LH_MIN_SEO || 0.9)
};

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

let server;
let chrome;
let exitCode = 0;

try {
  server = spawn(process.execPath, [serverFile], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'production' },
    stdio: 'ignore'
  });

  const ready = await waitForServer();
  if (!ready) {
    throw new Error(`Server did not start on ${url}`);
  }

  const chromePath = findChrome();
  chrome = await chromeLauncher.launch({
    chromePath,
    chromeFlags: ['--headless=new', '--disable-gpu', '--no-sandbox']
  });

  const result = await lighthouse(
    url,
    {
      port: chrome.port,
      output: 'json',
      logLevel: 'error',
      onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
      formFactor: 'mobile',
      screenEmulation: {
        mobile: true,
        width: 390,
        height: 844,
        deviceScaleFactor: 3,
        disabled: false
      }
    },
    undefined
  );

  if (!result || !result.lhr) {
    throw new Error('Lighthouse returned no result.');
  }

  const lhr = result.lhr;
  fs.mkdirSync(path.dirname(reportFile), { recursive: true });
  fs.writeFileSync(reportFile, typeof result.report === 'string' ? result.report : '');

  const scores = {};
  const failures = [];
  for (const key of Object.keys(LIMITS)) {
    const category = lhr.categories[key];
    const score = category ? Math.round(category.score * 100) : 0;
    scores[key] = score;
    const min = Math.round(LIMITS[key] * 100);
    if (score < min) failures.push(`${key} ${score} < ${min}`);
  }

  const audits = lhr.audits;
  const metric = (id) => (audits[id]?.displayValue ? String(audits[id].displayValue) : 'n/a');

  console.log('Mobile Lighthouse (390 x 844, production build)');
  console.log(`  URL: ${url}`);
  for (const [key, score] of Object.entries(scores)) {
    console.log(`  ${key}: ${score} (min ${Math.round(LIMITS[key] * 100)})`);
  }
  console.log(`  LCP: ${metric('largest-contentful-paint')}`);
  console.log(`  FCP: ${metric('first-contentful-paint')}`);
  console.log(`  CLS: ${metric('cumulative-layout-shift')}`);
  console.log(`  TBT: ${metric('total-blocking-time')}`);
  console.log(`  Report: ${path.relative(root, reportFile)}`);

  if (failures.length > 0) {
    console.error(`Lighthouse check failed: ${failures.join('; ')}`);
    exitCode = 1;
  } else {
    console.log('Lighthouse mobile check passed.');
  }
} catch (error) {
  console.error('Lighthouse mobile check failed:', error instanceof Error ? error.message : error);
  exitCode = 1;
} finally {
  if (chrome) {
    try {
      await chrome.kill();
    } catch {
      // Chrome already closed.
    }
  }
  if (server) {
    server.kill();
  }
}

process.exit(exitCode);
