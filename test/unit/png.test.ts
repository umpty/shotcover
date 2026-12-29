import { expect, test } from 'vitest';
import { decode } from '../../src/decode.ts';
import { bare, crc32, encodePng, layout } from '../../src/png.ts';

function sample(width: number, height: number, alpha: boolean): ImageData {
  const image = new ImageData(width, height);
  for (let at = 0; at < image.data.length; at += 4) {
    image.data[at] = (at / 4) % 251;
    image.data[at + 1] = (at / 8) % 241;
    image.data[at + 2] = 255 - ((at / 4) % 199);
    image.data[at + 3] = alpha && at % 12 === 0 ? 0 : 255;
  }
  return image;
}

async function bytes(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await blob.arrayBuffer());
}

/** A chunk of any type with the right length and checksum. */
function chunk(type: string, body: number[]): number[] {
  const name = [...type].map((letter) => letter.charCodeAt(0));
  const sum = crc32(new Uint8Array([...name, ...body]));
  const size = body.length;
  return [
    size >>> 24,
    (size >>> 16) & 255,
    (size >>> 8) & 255,
    size & 255,
    ...name,
    ...body,
    sum >>> 24,
    (sum >>> 16) & 255,
    (sum >>> 8) & 255,
    sum & 255,
  ];
}

test('the checksum is the one of the specification', () => {
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
});

test('a new file holds the header, the data and the end, and nothing else', async () => {
  const blob = await encodePng(sample(300, 200, false));
  const parts = layout(await bytes(blob));
  expect(blob.type).toBe('image/png');
  expect(parts.types[0]).toBe('IHDR');
  expect(parts.types.at(-1)).toBe('IEND');
  expect(parts.types.slice(1, -1).every((type) => type === 'IDAT')).toBe(true);
  expect(parts.trailing).toBe(0);
  expect(parts.sound).toBe(true);
});

test('the pixels come back as they went in', async () => {
  const image = sample(37, 29, false);
  const { image: back } = await decode(await encodePng(image), 'x');
  expect(back.width).toBe(37);
  expect(back.data).toEqual(image.data);
});

test('transparent pixels stay transparent and opaque ones keep their colour', async () => {
  const { image: back } = await decode(await encodePng(sample(16, 16, true)), 'x');
  expect(back.data[3]).toBe(0);
  expect(back.data[7]).toBe(255);
  expect([...back.data.subarray(4, 7)]).toEqual([1, 0, 254]);
});

test('a picture without pixels is refused', async () => {
  const none: ImageData = {
    width: 0,
    height: 4,
    data: new Uint8ClampedArray(0),
    colorSpace: 'srgb',
  };
  await expect(encodePng(none)).rejects.toThrow('no pixels');
});

test('everything but the header, the data and the end is cut away, also what follows the end', async () => {
  const plain = await bytes(await encodePng(sample(10, 10, false)));
  const header = plain.subarray(8, 33);
  const rest = plain.subarray(33);
  const dirty = new Uint8Array([
    ...plain.subarray(0, 8),
    ...header,
    ...chunk('tEXt', [1, 2, 3]),
    ...chunk('iCCP', [4, 5]),
    ...chunk('eXIf', [6]),
    ...chunk('tIME', [7, 8]),
    ...rest,
    ...chunk('IDAT', [9, 9, 9]),
    1,
    2,
    3,
  ]);
  expect(layout(dirty).types).toContain('iCCP');
  const clean = bare(dirty);
  expect(layout(clean).types.filter((type) => type !== 'IDAT')).toEqual(['IHDR', 'IEND']);
  expect(layout(clean).trailing).toBe(0);
  expect(layout(clean).sound).toBe(true);
  expect(clean).toEqual(plain);
});

test('what is not a PNG is not passed on', () => {
  expect(() => bare(new Uint8Array([1, 2, 3, 4]))).toThrow('not written as a PNG');
});

test('the walk through a file notices what does not belong', async () => {
  const good = await bytes(await encodePng(sample(10, 10, false)));
  expect(layout(new Uint8Array([...good, 1, 2, 3])).trailing).toBe(3);
  const inserted = new Uint8Array([
    ...good.subarray(0, 33),
    ...chunk('tEXt', [1]),
    ...good.subarray(33),
  ]);
  expect(layout(inserted).types).toContain('tEXt');
  const flipped = good.slice();
  flipped[20] = (flipped[20] ?? 0) ^ 1;
  expect(layout(flipped).sound).toBe(false);
  expect(layout(good.subarray(0, good.length - 5)).sound).toBe(false);
  expect(layout(new Uint8Array([1, 2, 3])).sound).toBe(false);
});
