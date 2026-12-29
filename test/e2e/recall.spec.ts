import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { type Box, readFloors, readTruth } from '../corpus/truth.ts';
import { checked, openPicture, savePicture } from './flow.ts';
import { expect, test } from './site.ts';

const sets = ['tuning', 'holdout', 'review'] as const;
const floors = readFloors('test/corpus/floor.json');
const promised = ['mail', 'token', 'name', 'phone', 'iban', 'card', 'home'];

type Ink = { ink: number; left: number };

/** For each box of a secret: the pixels that differ from the ground in the original, and how many of them are not painted in the saved file. */
async function inkLeft(
  page: import('@playwright/test').Page,
  original: Buffer,
  saved: Uint8Array,
  boxes: readonly Box[],
): Promise<Ink[]> {
  return page.evaluate(
    async ([first, second, list]) => {
      const pixels = async (text: string) => {
        const raw = atob(text);
        const bytes = Uint8Array.from(raw, (letter) => letter.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context?.drawImage(bitmap, 0, 0);
        return context?.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const before = await pixels(first ?? '');
      const after = await pixels(second ?? '');
      if (before === undefined || after === undefined) {
        return [];
      }
      return (list ?? []).map((box) => {
        const x0 = Math.max(0, Math.round(box.x));
        const y0 = Math.max(0, Math.round(box.y));
        const x1 = Math.min(before.width, Math.round(box.x + box.w));
        const y1 = Math.min(before.height, Math.round(box.y + box.h));
        const channels: number[][] = [[], [], []];
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            for (let c = 0; c < 3; c++) {
              channels[c]?.push(before.data[(y * before.width + x) * 4 + c] ?? 0);
            }
          }
        }
        const ground = channels.map(
          (values) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0,
        );
        let ink = 0;
        let left = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const at = (y * before.width + x) * 4;
            const differs = [0, 1, 2].some(
              (c) => Math.abs((before.data[at + c] ?? 0) - (ground[c] ?? 0)) > 45,
            );
            if (differs) {
              ink++;
              const bar = [0, 1, 2].every((c) => after.data[at + c] === 17);
              left += bar ? 0 : 1;
            }
          }
        }
        return { ink, left };
      });
    },
    [original.toString('base64'), Buffer.from(saved).toString('base64'), boxes] as const,
  );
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
  test(`how much of the ${set} set is covered in the saved file, never below the floor`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'the numbers are those of Chromium');
    test.setTimeout(1_500_000);
    const directory = `test/corpus/${set}`;
    const truth = readTruth(directory);
    const total: Record<string, number> = {};
    const full: Record<string, number> = {};
    const partly: Record<string, number> = {};
    const lost: string[] = [];
    let extra = 0;
    await page.goto('');
    for (const file of readdirSync(directory).filter((name) => /\.(png|jpg)$/.test(name))) {
      const original = readFileSync(`${directory}/${file}`);
      await openPicture(page, `${directory}/${file}`, 180_000);
      const here = truth[file] ?? [];
      const onBoxes = await page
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
      let saved: Uint8Array | undefined;
      if (onBoxes.length > 0) {
        saved = await savePicture(page);
        await checked(page);
      }
      const places: Box[] = onBoxes.map(([x = 0, y = 0, w = 0, h = 0]) => ({
        x: x / 100,
        y: y / 100,
        w: w / 100,
        h: h / 100,
      }));
      for (const secret of here) {
        total[secret.kind] = (total[secret.kind] ?? 0) + 1;
        const measured =
          saved === undefined
            ? secret.boxes.map(() => ({ ink: 1, left: 1 }))
            : await inkLeft(page, original, saved, secret.boxes);
        const ink = measured.reduce((sum, one) => sum + one.ink, 0);
        const left = measured.reduce((sum, one) => sum + one.left, 0);
        if (left === 0) {
          full[secret.kind] = (full[secret.kind] ?? 0) + 1;
        } else if (left < ink * 0.75) {
          partly[secret.kind] = (partly[secret.kind] ?? 0) + 1;
          lost.push(`${file} ${secret.kind} partly`);
        } else {
          lost.push(`${file} ${secret.kind} missed`);
        }
      }
      const header = saved === undefined ? undefined : new DataView(saved.buffer, saved.byteOffset);
      const dimensions = {
        width: header?.getUint32(16) ?? 1,
        height: header?.getUint32(20) ?? 1,
      };
      extra += places.filter(
        (place) =>
          !here.some((secret) =>
            secret.boxes.some((box) =>
              touches(box, {
                x: place.x * dimensions.width,
                y: place.y * dimensions.height,
                w: place.w * dimensions.width,
                h: place.h * dimensions.height,
              }),
            ),
          ),
      ).length;
    }
    const kinds = Object.keys(total).filter((kind) => promised.includes(kind));
    const sum = (record: Record<string, number>) =>
      kinds.reduce((one, kind) => one + (record[kind] ?? 0), 0);
    const report = {
      set,
      secrets: sum(total),
      full: sum(full),
      partly: sum(partly),
      missed: sum(total) - sum(full) - sum(partly),
      total,
      kinds: full,
      partlyKinds: partly,
      extra,
      lost,
    };
    writeFileSync(`test-results/recall-${set}.json`, `${JSON.stringify(report, null, 1)}\n`);
    console.log(
      `${set}: ${report.full} of ${report.secrets} fully covered, ${report.partly} half covered, ${report.missed} missed, ${extra} places covered where nothing was`,
    );
    for (const [kind, floor] of Object.entries(floors[set] ?? {}).filter(
      ([name]) => name !== 'extra',
    )) {
      expect(full[kind] ?? 0, `${set} ${kind}`).toBeGreaterThanOrEqual(floor);
    }
    expect(extra).toBeLessThanOrEqual(floors[set]?.['extra'] ?? 0);
  });
}
