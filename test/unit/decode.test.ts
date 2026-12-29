import { expect, test } from 'vitest';
import { decode, Refusal } from '../../src/decode.ts';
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
