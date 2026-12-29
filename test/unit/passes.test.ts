import { expect, test } from 'vitest';
import { ink, type Line, lumas, merge, plan } from '../../src/passes.ts';

test('a small picture is enlarged more than a large one, and a large one is read in strips', () => {
  expect(plan(800, 400).scale).toBe(3);
  expect(plan(1500, 400).scale).toBe(2);
  expect(plan(2400, 400).scale).toBe(1.5);
  expect(plan(3200, 400).scale).toBe(1);
  expect(plan(12000, 400).scale).toBe(0.5);
  const { bands } = plan(800, 5000);
  expect(bands.length).toBeGreaterThan(2);
  expect(bands[0]?.from).toBe(0);
  expect(bands.at(-1)?.to).toBe(5000);
  for (const [at, band] of bands.entries()) {
    expect(band.top).toBeLessThanOrEqual(band.from);
    expect(band.bottom).toBeGreaterThanOrEqual(band.to);
    expect(band.from).toBe(bands[at - 1]?.to ?? 0);
  }
});

test('dark ground is read inverted, mixed ground both ways', () => {
  expect(ink(new Uint8Array(100).fill(255))).toBe('dark');
  expect(ink(new Uint8Array(100).fill(10))).toBe('light');
  expect(ink(Uint8Array.from({ length: 100 }, (_, at) => (at < 30 ? 10 : 255)))).toBe('both');
  expect(ink(new Uint8Array(0))).toBe('dark');
});

test('the samples come from the rows asked for', () => {
  const image = new ImageData(10, 10);
  for (let at = 0; at < image.data.length; at += 4) {
    const row = Math.floor(at / 4 / 10);
    image.data.set([row < 5 ? 0 : 255, row < 5 ? 0 : 255, row < 5 ? 0 : 255, 255], at);
  }
  expect(Math.max(...lumas(image, 0, 5))).toBe(0);
  expect(Math.min(...lumas(image, 5, 10))).toBe(255);
});

test('two readings of one place keep the more certain word', () => {
  const box = { x: 0, y: 0, w: 50, h: 20 };
  const first: Line[] = [{ words: [{ text: 'w0rd', confidence: 40, box }] }];
  const second: Line[] = [
    { words: [{ text: 'word', confidence: 90, box: { ...box, x: 2 } }] },
    { words: [{ text: 'other', confidence: 70, box: { x: 200, y: 0, w: 50, h: 20 } }] },
  ];
  const merged = merge([first, second]);
  expect(merged.flatMap((line) => line.words.map((word) => word.text))).toEqual(['word', 'other']);
});
