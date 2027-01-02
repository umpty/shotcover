import { readTruth } from '../corpus/truth.ts';
import { checked, drawn, openPicture, savePicture } from './flow.ts';
import { readPng } from './png.ts';
import { expect, test } from './site.ts';

const mail = 'test/corpus/tuning/02-mail-light-1x.png';
const chat = 'test/corpus/mixed/10-chat-work-light.png';

test('Ctrl S while the picture is still being read does nothing, and the button is closed', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto('');
  const buffer = await drawn(page, 6000, 4500, [
    ['write to marlou.veenstra@voorbeeld.test today', 300, 200],
    ['write to marlou.veenstra@voorbeeld.test today', 300, 2200],
  ]);
  await page.setInputFiles('#file', { name: 'large.png', mimeType: 'image/png', buffer });
  await expect(page.locator('#status')).toHaveText('Reading');
  await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#copy')).toBeDisabled();
  await page.keyboard.press('Control+s');
  await page.keyboard.press('Meta+s');
  await expect(page.locator('#review')).toBeHidden();
  let downloaded = false;
  page.on('download', () => {
    downloaded = true;
  });
  await expect(page.locator('#status')).toHaveText('Reading done', { timeout: 200_000 });
  expect(downloaded).toBe(false);
  await expect(page.locator('#save')).toBeEnabled();
});

test('a second picture ends the save of the first, and nothing of the first is in the second', async ({
  page,
}) => {
  await page.goto('');
  await openPicture(page, mail);
  await page.locator('#save').click();
  await expect(page.locator('#review')).toBeVisible();
  const white = await drawn(page, 800, 500, []);
  await page.setInputFiles('#file', { name: 'white.png', mimeType: 'image/png', buffer: white });
  await expect(page.locator('#review')).toBeHidden();
  await expect(page.locator('#status')).toHaveText('Reading done', { timeout: 100_000 });
  await page.keyboard.press('n');
  const png = readPng(await savePicture(page));
  expect([png.width, png.height]).toEqual([800, 500]);
  let leaked = 0;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const [r = 0, g = 0, b = 0] = png.pixel(x, y);
      const white2 = r === 255 && g === 255 && b === 255;
      const bar = r === 17 && g === 17 && b === 17;
      leaked += white2 || bar ? 0 : 1;
    }
  }
  expect(leaked).toBe(0);
});

test('a box that the person changed is kept when a name is typed, and so is its state', async ({
  page,
}) => {
  await page.goto('');
  await openPicture(page, chat);
  const found = page.locator('#marks button:not([data-sort="hand"])').first();
  await found.click();
  const state = await found.getAttribute('aria-pressed');
  const id = await found.getAttribute('data-id');
  await found.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Enter');
  const mark = page.locator(`#marks button[data-id="${id}"]`);
  const width = await mark.evaluate((button) =>
    button instanceof HTMLElement ? button.style.width : '',
  );
  const left = await mark.evaluate((button) =>
    button instanceof HTMLElement ? button.style.left : '',
  );
  await page.fill('#names', 'Aisha');
  await expect(page.locator('#nameinfo')).toContainText('Aisha');
  await expect(mark).toHaveAttribute('aria-pressed', state ?? '');
  expect(
    await mark.evaluate((button) => (button instanceof HTMLElement ? button.style.width : '')),
  ).toBe(width);
  expect(
    await mark.evaluate((button) => (button instanceof HTMLElement ? button.style.left : '')),
  ).toBe(left);
});

test('dragging a covered box moves it and leaves it covered', async ({ page }) => {
  await page.goto('');
  await openPicture(page, mail);
  const box = page.locator('#marks button[data-sort="mail"]').first();
  const before = await box.boundingBox();
  const on = await page.locator('#covered').textContent();
  if (before === null) {
    throw new Error('no box');
  }
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 25, before.y + before.height / 2 + 4, {
    steps: 5,
  });
  await page.mouse.up();
  const after = await page.locator('#marks button[data-sort="mail"]').first().boundingBox();
  expect(Math.round((after?.x ?? 0) - before.x)).toBeGreaterThan(10);
  await expect(page.locator('#covered')).toHaveText(on ?? '');
  await expect(page.locator('#marks button[data-sort="mail"]').first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a typed name that is not found says so', async ({ page }) => {
  await page.goto('');
  await openPicture(page, chat);
  await page.fill('#names', 'Quentin Fairweather\nLucas');
  await expect(page.locator('#nameinfo')).toContainText(
    'Quentin Fairweather: not found by the reader',
  );
  await expect(page.locator('#nameinfo')).toContainText('Lucas: ');
});

for (const [width, height] of [
  [1024, 768],
  [390, 844],
] as const) {
  test(`at ${width} by ${height} the line beside Save and the button are in view without scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('');
    await openPicture(page, mail);
    await expect(page.locator('#guide')).toBeInViewport();
    await expect(page.locator('.limits')).toBeInViewport();
    await expect(page.locator('#save')).toBeInViewport();
    await expect(page.locator('#guide')).toContainText('Look through the picture yourself');
    await expect(page.locator('.limits')).toContainText('misses many names');
  });
}

test('the answer about the saved file goes away with the next change, and is never worded as complete', async ({
  page,
}) => {
  await page.goto('');
  await openPicture(page, mail);
  await savePicture(page);
  const text = await checked(page);
  expect(text.toLowerCase()).not.toContain('nothing');
  expect(text.toLowerCase()).not.toContain('safe');
  await page.locator('#marks button').first().click();
  await expect(page.locator('#reread')).toHaveText('Not saved yet');
});

test('after reading, undo has nothing to undo', async ({ page }) => {
  await page.goto('');
  await openPicture(page, mail);
  await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#marks button').first().click();
  await expect(page.locator('#undo')).toBeEnabled();
});

test('copying shows the result first and checks the copy', async ({
  page,
  browserName,
  context,
}) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test read the clipboard');
  test.skip(
    process.platform !== 'linux',
    'on a Mac the browser uses the clipboard of the person who runs the test',
  );
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('');
  await openPicture(page, mail);
  await page.locator('#copy').click();
  await expect(page.locator('#review')).toBeVisible();
  await expect(page.locator('#confirm')).toHaveText('Copy picture');
  await page.locator('#confirm').click();
  await expect(page.locator('#status')).toHaveText('Copied');
  expect(await checked(page)).toContain('The boxes are solid');
  const types = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return item?.types ?? [];
  });
  expect(types).toEqual(['image/png']);
});

test('text that was not read is marked as such, and not covered', async ({ page }) => {
  await page.goto('');
  const buffer = await drawn(
    page,
    900,
    500,
    [['write to marlou.veenstra@voorbeeld.test', 100, 80]],
    true,
  );
  await openPicture(page, { name: 'turned.png', mimeType: 'image/png', buffer });
  await expect(page.locator('#marks button[data-sort="unread"]').first()).toBeAttached();
  await expect(page.locator('#looks')).toContainText('no reading');
  await expect(page.locator('#covered')).toHaveText('Nothing covered');
});

test('nothing is saved when nothing is covered', async ({ page }) => {
  await page.goto('');
  const buffer = await drawn(page, 600, 200, [['Just a few plain words', 40, 80]]);
  await openPicture(page, { name: 'plain.png', mimeType: 'image/png', buffer });
  await expect(page.locator('#covered')).toHaveText('Nothing covered');
  await page.locator('#save').click();
  await expect(page.locator('#review')).toBeHidden();
  await expect(page.locator('#status')).toContainText('nothing to save');
});

test('with Draw on, a finger draws a box, and without it the picture only scrolls', async ({
  page,
}) => {
  await page.goto('');
  await openPicture(page, mail);
  const touchDrag = () =>
    page.locator('#marks').evaluate((surface) => {
      const rect = surface.getBoundingClientRect();
      const at = (x: number, y: number) => ({
        bubbles: true,
        pointerId: 7,
        pointerType: 'touch',
        button: 0,
        clientX: rect.left + x * rect.width,
        clientY: rect.top + y * rect.height,
      });
      surface.dispatchEvent(new PointerEvent('pointerdown', at(0.6, 0.7)));
      surface.dispatchEvent(new PointerEvent('pointermove', at(0.8, 0.9)));
      surface.dispatchEvent(new PointerEvent('pointerup', at(0.8, 0.9)));
    });
  await touchDrag();
  await expect(page.locator('#covered')).not.toContainText('by hand');
  await page.locator('#draw').click();
  await touchDrag();
  await expect(page.locator('#covered')).toContainText('1 box by hand');
});

test('printing the page prints no picture', async ({ page }) => {
  await page.goto('');
  await openPicture(page, mail);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#stage')).toBeHidden();
  await expect(page.locator('#picture')).toBeHidden();
});

test('on a phone the result is shown large before saving, and can be seen whole', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('');
  await openPicture(page, mail);
  await page.locator('#save').click();
  const result = page.locator('#result');
  const width = async () => (await result.boundingBox())?.width ?? 0;
  expect(await width()).toBeGreaterThan(600);
  await expect(page.locator('#confirm')).toBeInViewport();
  await expect(page.locator('#back')).toBeInViewport();
  await page.locator('#larger').click();
  expect(await width()).toBeLessThanOrEqual(390);
});

test('the largest picture the page accepts is read, covered and saved', async ({ page }) => {
  test.setTimeout(420_000);
  await page.goto('');
  const buffer = await drawn(page, 7000, 5700, [
    ['write to marlou.veenstra@voorbeeld.test today', 300, 200],
    ['write to marlou.veenstra@voorbeeld.test today', 5000, 5600],
  ]);
  await openPicture(page, { name: 'largest.png', mimeType: 'image/png', buffer }, 360_000);
  await expect(page.locator('#covered')).toHaveText('2 mail addresses');
  const png = readPng(await savePicture(page));
  expect([png.width, png.height]).toEqual([7000, 5700]);
  expect(png.pixel(700, 192).slice(0, 3)).toEqual([17, 17, 17]);
  expect(png.pixel(5400, 5592).slice(0, 3)).toEqual([17, 17, 17]);
  expect(await checked(page)).toContain('The boxes are solid');
});

test('saving paints a copy: a box switched off afterwards shows the original again in the next file', async ({
  page,
}) => {
  await page.goto('');
  await openPicture(page, mail);
  const row = page.locator('#list button[data-role="toggle"][aria-pressed="true"]').first();
  const id = await row.getAttribute('data-id');
  const box = await page
    .locator(`#marks button[data-id="${id}"]`)
    .evaluate((button) =>
      button instanceof HTMLElement
        ? [button.style.left, button.style.top, button.style.width, button.style.height].map(
            (value) => Number.parseFloat(value),
          )
        : [],
    );
  const [left = 0, top = 0, width = 0, height = 0] = box;
  const bar = (png: ReturnType<typeof readPng>): number => {
    const y = Math.round(((top + height / 2) / 100) * png.height);
    let count = 0;
    for (let x = Math.ceil((left / 100) * png.width); x < ((left + width) / 100) * png.width; x++) {
      const [r, g, b] = png.pixel(x, y);
      count += r === 17 && g === 17 && b === 17 ? 1 : 0;
    }
    return count / ((width / 100) * png.width);
  };
  expect(bar(readPng(await savePicture(page)))).toBeGreaterThan(0.95);
  await page.locator(`#list button[data-role="toggle"][data-id="${id}"]`).click();
  expect(bar(readPng(await savePicture(page)))).toBeLessThan(0.8);
});

test('a place to look at that the person switched on stays on when a name is typed', async ({
  page,
}) => {
  await page.goto('');
  const buffer = await drawn(
    page,
    900,
    500,
    [['write to marlou.veenstra@voorbeeld.test', 100, 80]],
    true,
  );
  await openPicture(page, { name: 'turned.png', mimeType: 'image/png', buffer });
  const place = page.locator('#marks button[data-sort="unread"]').first();
  await place.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#covered')).toContainText('1 place with text, not read');
  await page.fill('#names', 'Aisha');
  await expect(page.locator('#nameinfo')).toContainText('Aisha');
  await expect(page.locator('#covered')).toContainText('1 place with text, not read');
});

test('a box over most of a find, then a typed name: no painted pixel is lost', async ({ page }) => {
  await page.goto('');
  const buffer = await drawn(page, 900, 220, [
    ['From: Jan <jan@voorbeeld.test>', 100, 80],
    ['Subject: the plan for next week', 100, 130],
  ]);
  await openPicture(page, { name: 'one.png', mimeType: 'image/png', buffer });
  const first = readPng(await savePicture(page));
  const mail = await page.locator('#marks button[data-sort="mail"]').boundingBox();
  if (mail === null) {
    throw new Error('no mail box');
  }
  await page.mouse.move(mail.x - 12, mail.y - 12);
  await page.mouse.down();
  await page.mouse.move(mail.x + mail.width * 0.9, mail.y + mail.height + 12, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#covered')).toContainText('1 box by hand');
  await page.fill('#names', 'Budget');
  await expect(page.locator('#nameinfo')).toContainText('Budget');
  const second = readPng(await savePicture(page));
  let lost = 0;
  for (let y = 0; y < first.height; y++) {
    for (let x = 0; x < first.width; x++) {
      lost += first.pixel(x, y)[0] === 17 && second.pixel(x, y)[0] !== 17 ? 1 : 0;
    }
  }
  expect(lost).toBe(0);
});

test('a password and a key in a settings file are covered', async ({ page }) => {
  await page.goto('');
  const buffer = await drawn(page, 900, 300, [
    ['{', 40, 40],
    ['  "user": "admin",', 40, 90],
    [`  "password": "${['Winter', '2026pass'].join('')}",`, 40, 140],
    [`  "api_key": "${['abc123', 'def456'].join('')}"`, 40, 190],
    ['}', 40, 240],
  ]);
  await openPicture(page, { name: 'settings.png', mimeType: 'image/png', buffer });
  await expect(page.locator('#covered')).toHaveText('2 tokens');
});

test('a large box drawn over the finds, a name typed, the box removed: the covers are still there', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto('');
  await openPicture(page, mail);
  await expect(page.locator('#covered')).toContainText('3 mail addresses');
  const surface = await page.locator('#marks').boundingBox();
  if (surface === null) {
    throw new Error('no picture');
  }
  await page.mouse.move(surface.x + surface.width - 3, surface.y + surface.height - 3);
  await page.mouse.down();
  await page.mouse.move(surface.x + 2, surface.y + 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#covered')).toContainText('1 box by hand');
  await page.fill('#names', 'Budget');
  await expect(page.locator('#nameinfo')).toContainText('Budget');
  await page.locator('#list button[data-role="remove"]').click();
  await expect(page.locator('#covered')).not.toContainText('by hand');
  await expect(page.locator('#covered')).toContainText('3 mail addresses');
  const png = readPng(await savePicture(page));
  const secrets = (readTruth('test/corpus/tuning')['02-mail-light-1x.png'] ?? []).filter(
    (secret) => secret.kind === 'mail',
  );
  expect(secrets).toHaveLength(3);
  for (const box of secrets.flatMap((secret) => secret.boxes)) {
    const y = Math.round(box.y + box.h / 2);
    let count = 0;
    for (let x = box.x; x < box.x + box.w; x++) {
      count += png.pixel(x, y)[0] === 17 ? 1 : 0;
    }
    expect(count / box.w).toBeGreaterThan(0.95);
  }
});
