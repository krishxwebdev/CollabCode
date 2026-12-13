import { test, expect, type Page } from '@playwright/test';

async function signup(page: Page, name: string) {
  await page.goto('/login'); await page.getByRole('button', { name: 'Create an account', exact: true }).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email address').fill(`${name.toLowerCase()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('Browser-password-123');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('heading', { name: `Good to see you, ${name}.` })).toBeVisible();
}
async function insertCode(page: Page, value: string) {
  await page.getByRole('textbox', { name: 'Shared JavaScript code editor', exact: true }).focus();
  await page.keyboard.insertText(value);
}
async function expectCode(page: Page, value: string) {
  await expect(page.locator('.view-lines')).toContainText(value);
}

test('complete browser journey: accounts, invites, live edits, permissions, saving, and deletion', async ({ browser, page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signup(page, 'Student');
  await page.screenshot({ path: 'test-results/dashboard-empty.png', fullPage: true });
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await page.getByLabel('Room name', { exact: true }).fill('Weekend project');
  await page.getByRole('dialog').getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Weekend project', exact: true })).toBeVisible();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await insertCode(page, 'const greeting = "Hello together";');
  await expectCode(page, 'Hello together');
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  const roomUrl = page.url();
  await page.getByRole('button', { name: 'Invite & manage' }).click();
  await page.getByRole('button', { name: 'Create invitation link' }).click();
  const inviteUrl = await page.getByLabel('Share this link').inputValue();
  await page.getByRole('button', { name: 'Close dialog' }).click();

  const friendContext = await browser.newContext(); const friend = await friendContext.newPage();
  friend.on('pageerror', (error) => errors.push(error.message));
  await signup(friend, 'Friend'); await friend.goto(inviteUrl);
  await expect(friend.getByRole('heading', { name: 'Join Weekend project' })).toBeVisible();
  await friend.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(friend.getByText('All changes saved', { exact: true })).toBeVisible();
  await expectCode(friend, 'Hello together');
  await insertCode(friend, '// A friend joined\n');
  await expectCode(page, 'A friend joined');
  // Remote cursor-only movement must leave the local typing position unchanged.
  await page.getByRole('textbox', { name: 'Shared JavaScript code editor', exact: true }).focus();
  await page.keyboard.press('Control+Home');
  await friend.getByRole('textbox', { name: 'Shared JavaScript code editor', exact: true }).focus();
  await friend.keyboard.press('Control+End');
  await expect(page.locator('.editor-footer')).toContainText('Ln 1, Col 1');
  await expect(page.locator('.participant-list')).toContainText('Friend');
  await expect.poll(() => page.locator('[class*="yRemoteSelectionHead-"]').count()).toBeGreaterThan(0);
  await insertCode(page, 'LOCAL_UNDO');
  await page.keyboard.press('Control+z');
  await expect(page.locator('.view-lines')).not.toContainText('LOCAL_UNDO');
  await expectCode(page, 'A friend joined');
  await page.screenshot({ path: 'test-results/room-collaboration.png', fullPage: true });

  // Open tabs retain local changes while temporarily disconnected.
  await friendContext.setOffline(true);
  await expect(friend.getByText('Reconnecting', { exact: true })).toBeVisible();
  await insertCode(friend, '// offline edit\n');
  await insertCode(page, '// online edit\n');
  await friendContext.setOffline(false);
  await expectCode(page, 'offline edit'); await expectCode(friend, 'online edit');
  await expect(friend.getByText('All changes saved', { exact: true })).toBeVisible();

  // The owner reduces a live editor to viewer.
  await page.getByRole('button', { name: 'Invite & manage' }).click();
  await page.getByRole('button', { name: 'Members', exact: true }).click();
  await page.getByLabel('Role for Friend').selectOption('viewer');
  await expect(friend.getByText('Read-only · follow the session live')).toBeVisible();
  await expect(friend.getByRole('button', { name: 'Paste', exact: true })).toBeDisabled();
  await expect(friend.getByRole('button', { name: 'Copy', exact: true })).toBeEnabled();
  await expect(friend.getByText('All changes saved', { exact: true })).toBeVisible();
  await expectCode(friend, 'offline edit');
  const before = await friend.locator('.view-lines').innerText();
  await insertCode(friend, 'REJECT_ME'); expect(await friend.locator('.view-lines').innerText()).toBe(before);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.reload(); await expectCode(page, 'offline edit');
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'My rooms' }).click();
  await expect(page.getByRole('heading', { name: 'Weekend project', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/dashboard-room.png', fullPage: true });
  await page.getByRole('button', { name: 'Learning guide' }).click();
  await expect(page.getByRole('heading', { name: 'Build it. Understand it.' })).toBeVisible();
  await page.getByRole('button', { name: '6. Live collaboration', exact: true }).click();
  await expect(page.getByText('WebSockets carry updates.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();

  await page.goto(roomUrl); await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Invite & manage' }).click();
  await page.getByRole('button', { name: 'Room settings' }).click();
  await page.getByLabel('Type “Weekend project” to confirm').fill('Weekend project');
  await page.getByRole('button', { name: 'Permanently delete room' }).click();
  await expect(page.getByRole('heading', { name: 'Your first room is a fresh start.' })).toBeVisible();
  await expect(friend.getByRole('alert').filter({ hasText: 'The owner deleted this room.' })).toBeVisible();
  expect(errors).toEqual([]); await friendContext.close();
});

test('small screens remain usable and sign-out protects private pages', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signup(page, 'Mobile');
  await expect(page.getByRole('button', { name: 'Create room', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/dashboard-mobile.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.reload(); await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
  await page.screenshot({ path: 'test-results/login-mobile.png', fullPage: true });
});

test('clipboard, JavaScript execution limits, and HTML preview', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signup(page, 'Runner');
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await page.getByLabel('Room name', { exact: true }).fill('Execution practice');
  await page.getByRole('dialog').getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  const editor = page.getByRole('textbox', { name: 'Shared JavaScript code editor', exact: true });
  async function replace(source: string) {
    await editor.focus(); await page.keyboard.press('Control+a');
    await page.evaluate((text) => navigator.clipboard.writeText(text), source);
    await page.keyboard.press('Control+v');
    await expect(page.getByText('All changes saved', { exact: true })).toBeVisible();
  }
  await replace('console.log("Hello runner", 2 + 3);');
  await editor.focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+c');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('Hello runner');
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByText('Selection copied.')).toBeVisible();
  await page.evaluate(() => navigator.clipboard.writeText('console.log("Pasted code");'));
  await page.getByRole('button', { name: 'Paste', exact: true }).click();
  await expectCode(page, 'Pasted code');
  await page.keyboard.press('Control+z'); await expectCode(page, 'Hello runner');
  await page.keyboard.press('Control+Shift+z'); await expectCode(page, 'Pasted code');
  await editor.focus(); await page.keyboard.press('Control+a');
  await page.evaluate(() => navigator.clipboard.writeText('console.log("Native paste", 5);'));
  await page.keyboard.press('Control+v');
  await expectCode(page, 'Native paste');
  await page.getByRole('button', { name: 'Run code' }).click();
  await expect(page.getByLabel('Program output')).toContainText('Native paste 5');
  await expect(page.getByText('Finished', { exact: true })).toBeVisible();
  await replace('console.log(typeof document, typeof localStorage); await fetch("http://localhost:3071/api/me").catch(() => console.log("network blocked"));');
  await page.getByRole('button', { name: 'Run code' }).click();
  await expect(page.getByLabel('Program output')).toContainText('undefined undefined');
  await expect(page.getByLabel('Program output')).toContainText('network blocked');
  await replace('throw new Error("intentional test error");');
  await page.getByRole('button', { name: 'Run code' }).click();
  await expect(page.getByText('Error: intentional test error', { exact: true })).toBeVisible();
  await replace('const broken = ;');
  await page.getByRole('button', { name: 'Run code' }).click();
  await expect(page.locator('.execution-status')).toContainText('SyntaxError');
  await replace('while (true) {}');
  await page.getByRole('button', { name: 'Run code' }).click();
  await expect(page.getByText('Execution stopped: 3 second time limit exceeded.')).toBeVisible();
  await replace('console.log("still works");');
  await page.getByRole('button', { name: 'Run code' }).click();
  await expect(page.getByLabel('Program output')).toContainText('still works');
  await page.screenshot({ path: 'test-results/javascript-runner.png', fullPage: true });
  await page.getByLabel('Execution language').selectOption('html');
  await replace('<h1>My HTML preview</h1><style>h1 {color: blue}</style><script>document.body.innerHTML="BAD"</script>');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.frameLocator('iframe[title="HTML preview"]').getByRole('heading', { name: 'My HTML preview' })).toBeVisible();
  await page.screenshot({ path: 'test-results/html-preview.png', fullPage: true });
});
