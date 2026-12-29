import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect } from './site.ts';

export type Upload = string | { name: string; mimeType: string; buffer: Buffer };

/** Opens a picture and waits until it is read. */
export async function openPicture(page: Page, file: Upload, timeout = 150_000): Promise<void> {
  await page.setInputFiles('#file', file);
  await expect(page.locator('#status')).toHaveText('Reading done', { timeout });
}

/** The two clicks of saving: the result is shown first, the second click writes the file. */
export async function savePicture(page: Page): Promise<Uint8Array> {
  await page.locator('#save').click();
  await expect(page.locator('#review')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#confirm').click(),
  ]);
  return new Uint8Array(readFileSync(await download.path()));
}

/** Waits until the check of the written file has said something. */
export async function checked(page: Page): Promise<string> {
  await expect(page.locator('#reread')).not.toHaveText(/Checking the file|Not saved yet/, {
    timeout: 150_000,
  });
  return (await page.locator('#reread').textContent()) ?? '';
}

/** A picture drawn in the page: white, with lines of text at given places. */
export async function drawn(
  page: Page,
  width: number,
  height: number,
  texts: readonly [string, number, number][],
  turned = false,
): Promise<Buffer> {
  const bytes = await page.evaluate(
    async ([w, h, list, turn]) => {
      const canvas = new OffscreenCanvas(w, h);
      const context = canvas.getContext('2d');
      if (context !== null) {
        context.fillStyle = 'white';
        context.fillRect(0, 0, w, h);
        context.fillStyle = 'black';
        context.font = '28px monospace';
        for (const [text, x, y] of list) {
          context.save();
          context.translate(x, y);
          if (turn) {
            context.rotate(Math.PI / 2);
          }
          context.fillText(text, 0, 0);
          context.restore();
        }
      }
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      return [...new Uint8Array(await blob.arrayBuffer())];
    },
    [width, height, texts, turned] as const,
  );
  return Buffer.from(bytes);
}
