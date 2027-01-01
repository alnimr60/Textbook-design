import { test, expect, type Page } from '@playwright/test';

// Phone-sized checks in WebKit (iPhone 13 profile, 390 x 844).
// These run against the production build and server.

async function openApp(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('pixelhint:tour:v1', 'done');
    } catch {
      // Ignore storage errors.
    }
  });
  await page.goto('/');
  await expect(page.locator('.textbook-page-sheet').first()).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('phone layout fits the screen and shows the phone bars', async ({ page }) => {
  const sizes = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    htmlScrollWidth: document.documentElement.scrollWidth,
    htmlClientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth
  }));

  expect(sizes.innerWidth).toBe(390);
  expect(sizes.htmlClientWidth).toBe(390);
  expect(sizes.htmlScrollWidth).toBeLessThanOrEqual(390);
  expect(sizes.bodyScrollWidth).toBeLessThanOrEqual(390);

  // Phone top bar: menu, Undo, Redo and PDF.
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'PDF', exact: true })).toBeVisible();

  // Desktop-only controls are hidden on the phone.
  await expect(page.getByTestId('more-menu-button')).toBeHidden();
  await expect(page.getByTestId('toggle-design-panel')).toBeHidden();

  // Bottom bar: Outline, Design and Add.
  const bottomNav = page.getByRole('navigation', { name: 'Workspace' });
  await expect(bottomNav).toBeVisible();
  await expect(bottomNav.getByRole('button', { name: 'Outline and document menu' })).toBeVisible();
  await expect(bottomNav.getByRole('button', { name: 'Design', exact: true })).toBeVisible();
  await expect(bottomNav.getByRole('button', { name: 'Add block' })).toBeVisible();
});

test('phone menu opens, scrolls on its own and keeps the page still', async ({ page }) => {
  // This WebKit build does not support overscroll-behavior (same as older iOS Safari).
  // Check the CSS values only when the engine supports them.
  const supportsOverscroll = await page.evaluate(() => CSS.supports('overscroll-behavior', 'contain'));
  const rootOverscroll = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('overscroll-behavior-y')
  );
  if (supportsOverscroll) expect(rootOverscroll).toBe('none');

  const bottomNav = page.getByRole('navigation', { name: 'Workspace' });
  await bottomNav.getByRole('button', { name: 'Outline and document menu' }).click();

  const drawer = page.getByRole('dialog', { name: 'Outline and document menu' });
  await expect(drawer).toBeVisible();

  const scroller = drawer.locator('.ph-drawer-scroll');
  const style = await scroller.evaluate((el) => {
    const computed = getComputedStyle(el);
    return {
      overscrollY: computed.getPropertyValue('overscroll-behavior-y'),
      touchAction: computed.touchAction,
      overflowY: computed.overflowY
    };
  });
  if (supportsOverscroll) expect(style.overscrollY).toBe('contain');
  expect(style.touchAction).toBe('pan-y');
  expect(style.overflowY).toBe('auto');

  // The menu has enough content to scroll.
  const before = await scroller.evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    scrollTop: el.scrollTop
  }));
  expect(before.scrollHeight).toBeGreaterThan(before.clientHeight);

  await scroller.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const atBottom = await scroller.evaluate((el) => el.scrollTop);
  expect(atBottom).toBeGreaterThan(0);

  // Try to scroll past the bottom edge. The page behind must not move.
  const panelBox = await drawer.locator('.ph-drawer-panel').boundingBox();
  expect(panelBox).not.toBeNull();
  if (panelBox) {
    await page.mouse.move(panelBox.x + panelBox.width / 2, panelBox.y + panelBox.height / 2);
    await page.mouse.wheel(0, 600).catch(() => {
      // Some engines do not send wheel events from the test driver.
    });
    await page.waitForTimeout(150);
  }

  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(atBottom);

  // The menu also works on the way back up.
  if (panelBox) {
    await page.mouse.wheel(0, -600).catch(() => {});
    await page.waitForTimeout(150);
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await drawer.getByRole('button', { name: 'Close menu' }).click();
  await expect(drawer).toBeHidden();
});

test('phone design sheet opens, uses 16px controls and shows quick sets only on Theme', async ({
  page
}) => {
  const bottomNav = page.getByRole('navigation', { name: 'Workspace' });
  await bottomNav.getByRole('button', { name: 'Design', exact: true }).click();

  const sheet = page.getByRole('dialog', { name: 'Design' });
  await expect(sheet).toBeVisible();

  // Quick sets are on the Theme tab.
  await expect(sheet.locator('[data-quick-sets]')).toBeVisible();

  // Text fields and selects must be 16px or more so iOS does not zoom on focus.
  const smallControls = await sheet.evaluate((root) => {
    const selector =
      'input:not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="range"]):not([type="file"]), select, textarea';
    return Array.from(root.querySelectorAll(selector))
      .filter((el) => {
        const style = getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden';
      })
      .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
      .map((el) => el.outerHTML.slice(0, 100));
  });
  expect(smallControls).toEqual([]);

  // Quick sets must not show on other tabs.
  await sheet.getByRole('button', { name: 'Page', exact: true }).click();
  await expect(sheet.locator('[data-quick-sets]')).toHaveCount(0);

  await sheet.getByRole('button', { name: 'Close design panel' }).click();
  await expect(sheet).toBeHidden();
});

test('phone PDF button opens export options', async ({ page }) => {
  await page.getByRole('button', { name: 'PDF', exact: true }).click();
  await expect(page.getByText('Export options').first()).toBeVisible();

  const controls = await page.evaluate(() => {
    const modal = Array.from(document.querySelectorAll('div')).find((el) =>
      el.textContent?.startsWith('Export options')
    );
    if (!modal) return [{ issue: 'modal not found' }];
    return Array.from(modal.querySelectorAll('select, input, textarea'))
      .filter((el) => {
        const type = (el.getAttribute('type') || '').toLowerCase();
        return !['checkbox', 'radio', 'file', 'color', 'range'].includes(type);
      })
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        fontSize: parseFloat(getComputedStyle(el).fontSize)
      }))
      .filter((item) => item.fontSize < 16);
  });
  expect(controls).toEqual([]);

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByText('Export options').first()).toBeHidden();
});

test('app opens offline after the first online load', async ({ page, context }) => {
  // First load registers the service worker. A reload lets it control the page
  // and fill its cache before the network goes away.
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return;
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000))
    ]);
  });
  await page.reload();
  await expect(page.locator('.textbook-page-sheet').first()).toBeVisible({ timeout: 30_000 });

  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
  expect(controlled).toBe(true);

  const offlineErrors: string[] = [];
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === 'error') offlineErrors.push(msg.text());
  };
  page.on('console', onConsole);
  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.textbook-page-sheet').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'PDF', exact: true })).toBeVisible();
    await page.waitForTimeout(500);
  } finally {
    await context.setOffline(false);
    page.off('console', onConsole);
  }
  // The service worker serves the manifest from its cache while offline.
  expect(offlineErrors.filter((text) => text.includes('manifest.webmanifest'))).toEqual([]);
});

test('phone PDF export shows progress and can be cancelled', async ({ page }) => {
  // Seed a chapter long enough that the export is still running when Cancel is tapped.
  await page.addInitScript(() => {
    try {
      const paragraph =
        'Learning depends on sleep, attention and practice. A short review each day keeps ideas fresh for longer. ';
      const rawText = ['Chapter 1', '', 'A Long Enough Chapter', '']
        .concat(Array.from({ length: 160 }, (_, i) => `Paragraph ${i + 1}. ${paragraph.repeat(2)}`))
        .join('\n\n');
      const chapter = {
        id: 'ch-cancel',
        name: 'Cancel Chapter',
        doc: {
          rawText,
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
        JSON.stringify({ name: 'Cancel Book', chapters: [chapter], activeChapterId: 'ch-cancel' })
      );
    } catch {
      // Ignore storage errors.
    }
  });
  await page.reload();
  await expect(page.locator('.textbook-page-sheet').first()).toBeVisible({ timeout: 45_000 });

  await page.getByRole('button', { name: 'PDF', exact: true }).click();
  await expect(page.getByText('Export options').first()).toBeVisible();
  await page.getByRole('button', { name: 'Export', exact: true }).click();

  const progress = page.getByTestId('export-progress');
  await expect(progress).toBeVisible({ timeout: 10_000 });
  await progress.getByRole('button', { name: 'Cancel export' }).click();

  await expect(page.getByText('Export cancelled.')).toBeVisible({ timeout: 15_000 });
  await expect(progress).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText('PDF Ready!')).toHaveCount(0);
});

test('device backup copy is saved before New document and can be restored', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('pixelhint:tour:v1', 'done');
      const chapter = {
        id: 'ch-backup',
        name: 'Backup Chapter',
        doc: {
          rawText: 'Chapter 1\n\nKeep this important paragraph safe.',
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
        JSON.stringify({ name: 'Backup Book', chapters: [chapter], activeChapterId: 'ch-backup' })
      );
    } catch {
      // Ignore storage errors.
    }
  });
  await page.reload();
  await expect(page.locator('.textbook-page-sheet').first()).toBeVisible({ timeout: 30_000 });

  const bottomNav = page.getByRole('navigation', { name: 'Workspace' });
  const openDrawer = async () => {
    await bottomNav.getByRole('button', { name: 'Outline and document menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Outline and document menu' });
    await expect(drawer).toBeVisible();
    return drawer;
  };

  let drawer = await openDrawer();
  await expect(drawer.getByTestId('restore-local-backup')).toBeDisabled();

  await drawer.getByRole('button', { name: 'New document', exact: true }).click();
  await expect(drawer).toBeHidden();

  drawer = await openDrawer();
  const restore = drawer.getByTestId('restore-local-backup');
  await expect(restore).toBeEnabled({ timeout: 10_000 });

  page.once('dialog', (dialog) => dialog.accept());
  await restore.click();
  await expect(drawer).toBeHidden();
  await expect
    .poll(async () => page.evaluate(() => localStorage.getItem('pixelhint:book:v1') || ''), {
      timeout: 10_000
    })
    .toContain('Keep this important paragraph safe.');
});

test('service worker registers in the production build', async ({ page }) => {
  const scriptUrl = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000))
    ]);
    if (!registration) return null;
    return (
      registration.active?.scriptURL ||
      registration.waiting?.scriptURL ||
      registration.installing?.scriptURL ||
      null
    );
  });
  expect(scriptUrl).toContain('/sw.js');
});
