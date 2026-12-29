import { expect, test } from 'vitest';
import type { Line } from '../../src/passes.ts';
import { cover } from '../../src/pixels.ts';
import { encodePng } from '../../src/png.ts';
import { verify } from '../../src/verify.ts';

const box = { x: 4, y: 4, w: 10, h: 6 };

async function written(boxes: readonly (typeof box)[]): Promise<Blob> {
  const image = new ImageData(30, 20);
  for (let at = 0; at < image.data.length; at += 4) {
    image.data.set([at % 200, 90, 30, 255], at);
  }
  cover(image, boxes);
  return encodePng(image);
}

const nothing = async (): Promise<Line[]> => [];

test('a covered file passes: bare, flat, nothing left', async () => {
  const report = await verify(await written([box]), [box], nothing, []);
  expect(report).toEqual({ bare: true, flat: true, left: [], read: true });
});

test('a box that was not painted is noticed', async () => {
  const report = await verify(await written([]), [box], nothing, []);
  expect(report.flat).toBe(false);
});

test('bytes after the end and chunks of other kinds are noticed', async () => {
  const good = new Uint8Array(await (await written([box])).arrayBuffer());
  const more = await verify(new Blob([good, new Uint8Array([1, 2, 3])]), [box], nothing, []);
  expect(more.bare).toBe(false);
  const text = new Uint8Array([0, 0, 0, 0, 0x74, 0x45, 0x58, 0x74, 0x7e, 0xf7, 0x0f, 0xc5]);
  const inserted = await verify(
    new Blob([good.subarray(0, 33), text, good.subarray(33)]),
    [box],
    nothing,
    [],
  );
  expect(inserted.bare).toBe(false);
});

test('what the reader still finds in the file is reported', async () => {
  const reread = async (): Promise<Line[]> => [
    {
      words: [
        { text: 'someone@voorbeeld.test', confidence: 90, box: { x: 0, y: 0, w: 100, h: 20 } },
      ],
    },
  ];
  const report = await verify(await written([box]), [box], reread, []);
  expect(report.left.map((finding) => finding.kind)).toEqual(['mail']);
});

test('without a reader the file is still checked, and it is said that it was not read', async () => {
  const report = await verify(await written([box]), [box], undefined, []);
  expect(report).toEqual({ bare: true, flat: true, left: [], read: false });
});
