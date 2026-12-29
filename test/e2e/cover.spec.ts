import { type Box, readTruth } from '../corpus/truth.ts';
import { corners, nearest, withOrientation } from '../exif.ts';
import { checked, openPicture, savePicture } from './flow.ts';
import { flatPng, readPng } from './png.ts';
import { expect, expectAccessible, expectFits, test } from './site.ts';

const tuning = 'test/corpus/tuning';
const truth = readTruth(tuning);

const load = openPicture;
const save = savePicture;

/** The share of the middle strip of a box that has the colour of the cover. */
function covered(png: ReturnType<typeof readPng>, box: Box): number {
  const middle = Math.round(box.y + box.h / 2);
  let count = 0;
  for (let x = box.x; x < box.x + box.w; x++) {
    const [r, g, b] = png.pixel(x, middle);
    count += r === 17 && g === 17 && b === 17 ? 1 : 0;
  }
  return count / box.w;
}

for (const file of [
  '00-terminal-light-1x.png',
  '12-terminal-light-2x.png',
  '21-terminal-light-3x.png',
  '14-mail-light-2x.png',
]) {
  test(`${file}: the mail addresses are painted in the file where they stood`, async ({ page }) => {
    await page.goto('');
    await load(page, `${tuning}/${file}`);
    const png = readPng(await save(page));
    expect([png.types[0], png.types.at(-1), png.trailing, png.sound]).toEqual([
      'IHDR',
      'IEND',
      0,
      true,
    ]);
    expect(png.types.filter((type) => type !== 'IDAT')).toEqual(['IHDR', 'IEND']);
    const mails = (truth[file] ?? []).filter((secret) => secret.kind === 'mail');
    expect(mails.length).toBeGreaterThan(0);
    for (const mail of mails) {
      for (const box of mail.boxes) {
        expect(covered(png, box)).toBeGreaterThan(0.95);
      }
    }
    expect(await checked(page)).toContain('The boxes are solid');
  });
}

test('everything can be done with the keyboard', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: 'Open a picture' }).focus();
  await page.setInputFiles('#file', `${tuning}/02-mail-light-1x.png`);
  await expect(page.locator('#status')).toHaveText('Reading done', { timeout: 100_000 });
  const covered = page.locator('#covered');
  const before = await covered.textContent();
  const first = page.locator('#marks button').first();
  await first.focus();
  await page.keyboard.press('Space');
  await expect(covered).not.toHaveText(before ?? '');
  await page.keyboard.press('Control+z');
  await expect(covered).toHaveText(before ?? '');
  await first.focus();
  const placed = await first.evaluate(
    (element) => element instanceof HTMLElement && element.style.left,
  );
  await page.keyboard.press('ArrowRight');
  expect(
    await first.evaluate((element) => element instanceof HTMLElement && element.style.left),
  ).toBe(placed);
  await page.keyboard.press('n');
  await expect(page.locator('#marks button:focus')).toHaveAttribute('data-sort', 'hand');
  const left = await page
    .locator('#marks button:focus')
    .evaluate((element) => element instanceof HTMLElement && element.style.left);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('#marks button:focus')).not.toHaveJSProperty('style.left', left);
  await expect(covered).toContainText('1 box by hand');
  await page.keyboard.press('Control+s');
  await expect(page.locator('#review')).toBeVisible();
  await expect(page.locator('#confirm')).toBeFocused();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('Enter'),
  ]);
  expect(download.suggestedFilename()).toBe('screenshot-covered.png');
  await page.locator('#marks button[data-sort="hand"]').focus();
  await page.keyboard.press('Delete');
  await expect(covered).not.toContainText('by hand');
});

test('the screen with a picture is accessible and fits a narrow window', async ({ page }) => {
  await page.goto('');
  await load(page, `${tuning}/04-chat-light-1x.png`);
  await expectAccessible(page);
  await expectFits(page);
});

test.describe('orientation', () => {
  for (const orientation of [1, 2, 3, 4, 5, 6, 7, 8]) {
    test(`a phone picture with orientation ${orientation} is shown and saved as it looks`, async ({
      page,
    }) => {
      await page.goto('');
      const stored = await page.evaluate(async () => {
        const canvas = new OffscreenCanvas(40, 20);
        const context = canvas.getContext('2d');
        const paint = (colour: string, x: number, y: number) => {
          if (context !== null) {
            context.fillStyle = colour;
            context.fillRect(x, y, 20, 10);
          }
        };
        paint('rgb(220 30 30)', 0, 0);
        paint('rgb(30 200 30)', 20, 0);
        paint('rgb(30 30 220)', 0, 10);
        paint('rgb(230 220 30)', 20, 10);
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
        return [...new Uint8Array(await blob.arrayBuffer())];
      });
      const buffer = Buffer.from(withOrientation(new Uint8Array(stored), orientation));
      await load(page, { name: 'phone.jpg', mimeType: 'image/jpeg', buffer });
      await page.keyboard.press('n');
      const png = readPng(await save(page));
      expect([png.width, png.height]).toEqual(orientation >= 5 ? [20, 40] : [40, 20]);
      const at = [
        [3, 3],
        [png.width - 4, 3],
        [3, png.height - 4],
        [png.width - 4, png.height - 4],
      ] as const;
      const found = at.map(([x, y]) => nearest(png.pixel(x, y)));
      expect(found).toEqual(corners[orientation]);
    });
  }
});

test.describe('kinds of picture', () => {
  for (const kind of ['png', 'jpg', 'gif', 'bmp', 'webp', 'avif', 'tiff', 'heic']) {
    test(`${kind}: it is read right or refused with a reason, never wrong`, async ({ page }) => {
      await page.goto('');
      await page.setInputFiles('#file', `test/fixtures/half.${kind}`);
      const problem = page.locator('#problem');
      const status = page.locator('#status');
      await expect(async () => {
        const refused = (await problem.textContent()) !== '';
        const read = (await status.textContent()) === 'Reading done';
        expect(refused || read).toBe(true);
      }).toPass({ timeout: 60_000 });
      if ((await problem.textContent()) === '') {
        await page.keyboard.press('n');
        const png = readPng(await save(page));
        expect([png.width, png.height]).toEqual([60, 40]);
        expect(nearest(png.pixel(5, 20))).toBe('red');
        expect(nearest(png.pixel(55, 20))).toBe('blue');
      } else {
        await expect(problem).toHaveText('This is not a picture the browser can read');
      }
    });
  }
});

test('a picture over the limit is refused with a reason', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('');
  const buffer = await flatPng(10_500, 10_000);
  await page.setInputFiles('#file', { name: 'large.png', mimeType: 'image/png', buffer });
  await expect(page.locator('#problem')).toHaveText(
    'The picture has 105 megapixels, the most that works here is 40',
    { timeout: 60_000 },
  );
  await expect(page.locator('#work')).toBeHidden();
});

test('a very large picture is read in strips and covered where its text is', async ({ page }) => {
  test.setTimeout(280_000);
  await page.goto('');
  const stored = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(6000, 4500);
    const context = canvas.getContext('2d');
    if (context !== null) {
      context.fillStyle = 'white';
      context.fillRect(0, 0, 6000, 4500);
      context.fillStyle = 'black';
      context.font = '28px monospace';
      for (const y of [200, 2200, 4300]) {
        context.fillText('write to marlou.veenstra@voorbeeld.test today', 300, y);
      }
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  await load(page, { name: 'large.png', mimeType: 'image/png', buffer: Buffer.from(stored) });
  await expect(page.locator('#covered')).toHaveText('3 mail addresses');
  const png = readPng(await save(page));
  expect([png.width, png.height]).toEqual([6000, 4500]);
  for (const y of [192, 2192, 4292]) {
    expect(png.pixel(700, y).slice(0, 3)).toEqual([17, 17, 17]);
  }
});
