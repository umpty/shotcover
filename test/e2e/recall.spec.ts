import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { type Box, readFloors, readTruth } from '../corpus/truth.ts';
import { readPng } from './png.ts';
import { expect, test } from './site.ts';

const sets = ['tuning', 'holdout'] as const;

const floors = readFloors('test/corpus/floor.json');

function strip(png: ReturnType<typeof readPng>, box: Box): number {
  const middle = Math.min(png.height - 1, Math.round(box.y + box.h / 2));
  let count = 0;
  for (let x = box.x; x < box.x + box.w; x++) {
    const [r, g, b] = png.pixel(Math.min(png.width - 1, x), middle);
    count += r === 17 && g === 17 && b === 17 ? 1 : 0;
  }
  return count / Math.max(1, box.w);
}

function touches(one: Box, other: Box): boolean {
  return (
    one.x < other.x + other.w &&
    other.x < one.x + one.w &&
    one.y < other.y + other.h &&
    other.y < one.y + one.h
  );
}

for (const set of sets) {
  test(`recall on the ${set} set, per kind, never below its floor`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'the numbers are those of Chromium');
    test.setTimeout(1_200_000);
    const directory = `test/corpus/${set}`;
    const truth = readTruth(directory);
    const total: Record<string, number> = {};
    const caught: Record<string, number> = {};
    const misses: string[] = [];
    let extra = 0;
    let secrets = 0;
    await page.goto('');
    for (const file of readdirSync(directory).filter((name) => /\.(png|jpg)$/.test(name))) {
      await page.setInputFiles('#file', `${directory}/${file}`);
      await expect(page.locator('#status')).toHaveText('Read', { timeout: 120_000 });
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#save').click(),
      ]);
      const png = readPng(new Uint8Array(readFileSync(await download.path())));
      await expect(page.locator('#reread')).not.toHaveText('Reading the file', {
        timeout: 120_000,
      });
      const on = await page
        .locator('#marks button[aria-pressed="true"]')
        .evaluateAll((buttons) =>
          buttons.map((button) =>
            button instanceof HTMLElement
              ? [button.style.left, button.style.top, button.style.width, button.style.height].map(
                  (value) => Number.parseFloat(value),
                )
              : [],
          ),
        );
      const places: Box[] = on.map(([x = 0, y = 0, w = 0, h = 0]) => ({
        x: (x / 100) * png.width,
        y: (y / 100) * png.height,
        w: (w / 100) * png.width,
        h: (h / 100) * png.height,
      }));
      const here = truth[file] ?? [];
      for (const secret of here) {
        total[secret.kind] = (total[secret.kind] ?? 0) + 1;
        secrets++;
        if (secret.boxes.every((box) => strip(png, box) >= 0.9)) {
          caught[secret.kind] = (caught[secret.kind] ?? 0) + 1;
        } else {
          misses.push(`${file} ${secret.kind}`);
        }
      }
      extra += places.filter(
        (place) => !here.some((secret) => secret.boxes.some((box) => touches(box, place))),
      ).length;
    }
    const recall = Object.fromEntries(
      Object.entries(total).map(([kind, count]) => [kind, (caught[kind] ?? 0) / count]),
    );
    const sum = Object.values(caught).reduce((one, other) => one + other, 0);
    writeFileSync(
      `test-results/recall-${set}.json`,
      `${JSON.stringify({ secrets, caught: sum, total, kinds: caught, recall, extra, misses }, null, 1)}\n`,
    );
    console.log(
      `${set}: ${sum} of ${secrets} covered in the saved file, ${extra} places covered where nothing was`,
    );
    for (const [kind, floor] of Object.entries(floors[set] ?? {}).filter(
      ([name]) => name !== 'extra',
    )) {
      expect(recall[kind] ?? 0, `${set} ${kind}`).toBeGreaterThanOrEqual(floor);
    }
    expect(extra).toBeLessThanOrEqual(floors[set]?.['extra'] ?? 0);
  });
}
