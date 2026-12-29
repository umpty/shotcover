import { expect, test } from 'vitest';
import { decode, peek, Refusal } from '../../src/decode.ts';
import { encodePng } from '../../src/png.ts';
import { colours, corners, nearest, withOrientation } from '../exif.ts';

async function stored(): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(40, 20);
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new Error('no canvas');
  }
  const paint = (name: string, x: number, y: number) => {
    const [r, g, b] = colours[name] ?? [];
    context.fillStyle = `rgb(${r} ${g} ${b})`;
    context.fillRect(x, y, 20, 10);
  };
  paint('red', 0, 0);
  paint('green', 20, 0);
  paint('blue', 0, 10);
  paint('yellow', 20, 10);
  return new Uint8Array(
    await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer(),
  );
}

function corner(image: ImageData, x: number, y: number): string {
  const at = (y * image.width + x) * 4;
  return nearest(image.data.subarray(at, at + 3));
}

test.each([1, 2, 3, 4, 5, 6, 7, 8])(
  'orientation %d is applied: the corners are where the screen shows them',
  async (orientation) => {
    const jpeg = withOrientation(await stored(), orientation);
    const { image } = await decode(new Blob([jpeg], { type: 'image/jpeg' }), 'x');
    const turned = orientation >= 5;
    expect([image.width, image.height]).toEqual(turned ? [20, 40] : [40, 20]);
    const found = [
      corner(image, 3, 3),
      corner(image, image.width - 4, 3),
      corner(image, 3, image.height - 4),
      corner(image, image.width - 4, image.height - 4),
    ];
    expect(found).toEqual(corners[orientation]);
  },
);

test('a file that is not a picture is refused with a reason', async () => {
  await expect(decode(new Blob(['not a picture']), 'x')).rejects.toBeInstanceOf(Refusal);
  await expect(decode(new Blob([]), 'x')).rejects.toThrow('empty');
});

test('a picture over the limit is refused before its pixels are read', async () => {
  const blob = await encodePng(new ImageData(50, 40));
  await expect(decode(blob, 'x', 1000)).rejects.toThrow('megapixels');
  await expect(decode(blob, 'x')).resolves.toBeDefined();
});

test('a picture that is too large is refused from its header, before it is decoded, with the size that works', async () => {
  const header = new Uint8Array(33);
  header.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  new DataView(header.buffer).setUint32(16, 10_500);
  new DataView(header.buffer).setUint32(20, 10_000);
  await expect(decode(new Blob([header]), 'x')).rejects.toThrow(
    'The picture has 105 megapixels, the most that works here is 40',
  );
});

test('the size of a picture is read from the header of each kind of file', () => {
  const png = new Uint8Array(24);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  new DataView(png.buffer).setUint32(16, 300);
  new DataView(png.buffer).setUint32(20, 200);
  expect(peek(png)).toEqual({ width: 300, height: 200 });
  const gif = new Uint8Array(10);
  gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 12, 0, 7, 0]);
  expect(peek(gif)).toEqual({ width: 12, height: 7 });
  const bmp = new Uint8Array(26);
  bmp.set([0x42, 0x4d]);
  new DataView(bmp.buffer).setInt32(18, 40, true);
  new DataView(bmp.buffer).setInt32(22, -30, true);
  expect(peek(bmp)).toEqual({ width: 40, height: 30 });
  const jpeg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 90, 0, 120, 3, 0, 0,
  ]);
  expect(peek(jpeg)).toEqual({ width: 120, height: 90 });
  expect(peek(new Uint8Array(40))).toBeUndefined();
  expect(peek(new Uint8Array([0xff, 0xd8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeUndefined();
});
