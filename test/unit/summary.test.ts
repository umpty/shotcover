import { expect, test } from 'vitest';
import type { Mark } from '../../src/model.ts';
import { checked, count, covered, guide, label, looks, place } from '../../src/summary.ts';

const size = { width: 300, height: 300 };
const mark = (sort: Mark['sort'], on: boolean, x = 10, y = 10, auto = true): Mark => ({
  id: 1,
  sort,
  on,
  auto,
  box: { x, y, w: 20, h: 10 },
});

test('the covered line counts each kind and says when nothing is covered', () => {
  expect(covered([])).toBe('Nothing covered');
  expect(
    covered([
      mark('mail', true),
      mark('mail', true),
      mark('token', true),
      mark('name', true),
      mark('hand', true, 0, 0, false),
      mark('card', false),
    ]),
  ).toBe('1 token, 2 mail addresses, 1 name, 1 box by hand');
});

test('a place is described by thirds', () => {
  expect(place({ x: 0, y: 0, w: 10, h: 10 }, size)).toBe('top left');
  expect(place({ x: 290, y: 290, w: 10, h: 10 }, size)).toBe('bottom right');
  expect(place({ x: 145, y: 145, w: 10, h: 10 }, size)).toBe('middle');
  expect(place({ x: 0, y: 145, w: 10, h: 10 }, size)).toBe('middle left');
  expect(place({ x: 145, y: 0, w: 10, h: 10 }, size)).toBe('top centre');
});

test('the look at line names what is open and where the first is', () => {
  expect(looks([mark('mail', true)], size)).toBeUndefined();
  expect(
    looks([mark('unsure', false), mark('unread', false, 290, 290), mark('card', false)], size),
  ).toBe(
    '1 word read with doubt, 1 place with text and no reading, 1 find that did not pass its check, first top left',
  );
  expect(count(1, 'a', 'b')).toBe('1 a');
  expect(count(2, 'a', 'b')).toBe('2 b');
});

test('labels say the kind and whether it passed its check', () => {
  expect(label(mark('mail', true))).toBe('Mail address');
  expect(label(mark('mail', false))).toBe('mail address, unchecked');
  expect(label(mark('unsure', false))).toBe('Word read with doubt');
  expect(label(mark('unread', false))).toBe('Text, not read');
  expect(label(mark('hand', true, 0, 0, false))).toBe('Box by hand');
});

test('the check of the file says what was looked at, and never that nothing is left or that it is safe', () => {
  const ok = { bare: true, flat: true, left: [], read: true };
  expect(checked(ok, size)).toEqual({
    text: 'The boxes are solid in the file. The reader misses things, so look yourself',
    bad: false,
  });
  expect(checked({ ...ok, bare: false }, size).bad).toBe(true);
  expect(checked({ ...ok, flat: false }, size).text).toContain('not one colour');
  expect(checked({ ...ok, read: false }, size).text).toContain('not available');
  const left = [{ kind: 'mail' as const, box: { x: 0, y: 0, w: 5, h: 5 }, sure: true }];
  expect(checked({ ...ok, left }, size).text).toBe(
    'The boxes are solid. The reader still finds 1 place, first top left',
  );
  for (const outcome of [ok, { ...ok, bare: false }, { ...ok, left }, { ...ok, read: false }]) {
    const text = checked(outcome, size).text.toLowerCase();
    expect(text).not.toContain('safe');
    expect(text).not.toContain('nothing');
    expect(text).not.toContain('left.');
    expect(text).not.toContain('no more');
  }
});

test('the line beside the save button counts what is covered and sends the person to look', () => {
  expect(guide([mark('mail', true), mark('name', true), mark('card', false)], size)).toBe(
    '2 covered. Look through the picture yourself. Places are marked to look at.',
  );
  expect(guide([mark('mail', true)], size)).toBe('1 covered. Look through the picture yourself.');
  expect(guide([], size)).toBe('0 covered. Look through the picture yourself.');
});

test('a doubtful place that the person switched on is counted', () => {
  expect(covered([mark('unsure', true), mark('unread', true)])).toBe(
    '1 doubtful place, 1 place with text, not read',
  );
});
