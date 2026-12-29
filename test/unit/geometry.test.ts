import { expect, test } from 'vitest';
import { area, equal, fromCorners, grow, join, overlap } from '../../src/geometry.ts';

test('a box grows outwards to whole pixels and stays inside the picture', () => {
  expect(grow({ x: 10.4, y: 10.4, w: 5.2, h: 5.2 }, 2, 100, 100)).toEqual({
    x: 8,
    y: 8,
    w: 10,
    h: 10,
  });
  expect(grow({ x: 1, y: 1, w: 5, h: 5 }, 4, 8, 8)).toEqual({ x: 0, y: 0, w: 8, h: 8 });
  expect(grow({ x: 200, y: 200, w: 5, h: 5 }, 1, 100, 100)).toEqual({ x: 199, y: 199, w: 0, h: 0 });
});

test('corners in any order make the same box', () => {
  expect(fromCorners(10, 20, 4, 2)).toEqual({ x: 4, y: 2, w: 6, h: 18 });
});

test('overlap, area, join and equality', () => {
  const one = { x: 0, y: 0, w: 10, h: 10 };
  const other = { x: 5, y: 5, w: 10, h: 10 };
  expect(overlap(one, other)).toBe(25);
  expect(overlap(one, { x: 10, y: 0, w: 5, h: 5 })).toBe(0);
  expect(area(one)).toBe(100);
  expect(join([one, other])).toEqual({ x: 0, y: 0, w: 15, h: 15 });
  expect(equal(one, { ...one })).toBe(true);
  expect(equal(one, other)).toBe(false);
});
