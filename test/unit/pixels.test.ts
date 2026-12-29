import { expect, test } from 'vitest';
import { clearInvisible, colour, cover, isFlat } from '../../src/pixels.ts';

function noise(width: number, height: number): ImageData {
  const image = new ImageData(width, height);
  for (let at = 0; at < image.data.length; at++) {
    image.data[at] = (at * 37 + (at >> 3) * 11) % 256;
    if (at % 4 === 3) {
      image.data[at] = 255;
    }
  }
  return image;
}

function pixel(image: ImageData, x: number, y: number): number[] {
  const at = (y * image.width + x) * 4;
  return [...image.data.subarray(at, at + 4)];
}

test('covering writes one flat colour into the pixels and leaves the rest alone', () => {
  const image = noise(20, 10);
  const before = new ImageData(new Uint8ClampedArray(image.data), 20, 10);
  cover(image, [{ x: 4, y: 2, w: 6, h: 3 }]);
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 20; x++) {
      const inside = x >= 4 && x < 10 && y >= 2 && y < 5;
      expect(pixel(image, x, y)).toEqual(inside ? [...colour] : pixel(before, x, y));
    }
  }
  expect(isFlat(image, { x: 4, y: 2, w: 6, h: 3 })).toBe(true);
  expect(isFlat(before, { x: 4, y: 2, w: 6, h: 3 })).toBe(false);
});

test('a box that sticks out is cut to the picture and a box outside does nothing', () => {
  const image = noise(8, 8);
  const before = new Uint8ClampedArray(image.data);
  cover(image, [{ x: 20, y: 20, w: 5, h: 5 }]);
  expect(image.data).toEqual(before);
  cover(image, [{ x: -3, y: -3, w: 6, h: 6 }]);
  expect(pixel(image, 2, 2)).toEqual([...colour]);
  expect(pixel(image, 3, 3)).not.toEqual([...colour]);
});

test('one changed pixel under a box is noticed', () => {
  const image = noise(10, 10);
  cover(image, [{ x: 0, y: 0, w: 10, h: 10 }]);
  image.data[4 * 33] = 0;
  expect(isFlat(image, { x: 0, y: 0, w: 10, h: 10 })).toBe(false);
});

test('pixels that cannot be seen hold no colour', () => {
  const image = noise(4, 4);
  image.data[3] = 0;
  image.data[0] = 200;
  clearInvisible(image);
  expect([...image.data.subarray(0, 4)]).toEqual([0, 0, 0, 0]);
  expect(image.data[7]).toBe(255);
});
