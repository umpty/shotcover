import { expect, test } from 'vitest';
import type { Line } from '../../src/passes.ts';
import { unread, unsure } from '../../src/unread.ts';

function page(draw: (context: OffscreenCanvasRenderingContext2D) => void): ImageData {
  const canvas = new OffscreenCanvas(800, 300);
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new Error('no canvas');
  }
  context.fillStyle = 'white';
  context.fillRect(0, 0, 800, 300);
  context.fillStyle = 'black';
  draw(context);
  return context.getImageData(0, 0, 800, 300);
}

test('a blank picture and a picture with a plain frame have no text-like places', () => {
  expect(
    unread(
      page(() => undefined),
      [],
    ),
  ).toEqual([]);
  expect(
    unread(
      page((context) => context.strokeRect(20.5, 20.5, 700, 200)),
      [],
    ),
  ).toEqual([]);
});

test('text that nothing read is marked, text that was read is not', () => {
  const image = page((context) => {
    context.font = '16px monospace';
    context.fillText('some text that was missed by the reader', 40, 100);
    context.fillText('and this line was read well enough', 40, 200);
  });
  const none = unread(image, []);
  expect(none).toHaveLength(2);
  const read: Line[] = [
    { words: [{ text: 'and', confidence: 90, box: { x: 36, y: 186, w: 320, h: 20 } }] },
  ];
  const left = unread(image, read);
  expect(left).toHaveLength(1);
  expect(left[0]?.y).toBeLessThan(120);
});

test('words read with doubt are listed and words read well are not', () => {
  const lines: Line[] = [
    {
      words: [
        { text: 'a', confidence: 30, box: { x: 0, y: 0, w: 5, h: 5 } },
        { text: 'b', confidence: 95, box: { x: 9, y: 0, w: 5, h: 5 } },
      ],
    },
  ];
  expect(unsure(lines)).toEqual([{ x: 0, y: 0, w: 5, h: 5 }]);
});

test('text that is turned a quarter is marked too', () => {
  const image = page((context) => {
    context.font = '16px monospace';
    context.translate(100, 40);
    context.rotate(Math.PI / 2);
    context.fillText('turned text that nothing read', 0, 0);
  });
  const found = unread(image, []);
  expect(found.length).toBeGreaterThan(0);
  expect(found.some((box) => box.h > box.w * 2)).toBe(true);
});
