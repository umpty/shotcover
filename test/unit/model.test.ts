import { expect, test } from 'vitest';
import type { Finding } from '../../src/kinds.ts';
import {
  addHand,
  change,
  empty,
  fresh,
  lookMark,
  move,
  redo,
  refresh,
  remove,
  resize,
  toCover,
  toggle,
  undo,
} from '../../src/model.ts';

const size = { width: 400, height: 300 };
const found: Finding[] = [
  { kind: 'mail', box: { x: 10, y: 10, w: 100, h: 20 }, sure: true },
  { kind: 'card', box: { x: 10, y: 50, w: 100, h: 20 }, sure: false },
];

const mailAndName: Finding[] = [
  { kind: 'mail', box: { x: 10, y: 10, w: 100, h: 20 }, sure: true },
  { kind: 'name', box: { x: 10, y: 200, w: 40, h: 20 }, sure: true, word: 'budget' },
];

test('findings that passed their check are covered, the others wait', () => {
  const state = refresh(empty, found);
  expect(state.marks.map((mark) => mark.on)).toEqual([true, false]);
  expect(new Set(state.marks.map((mark) => mark.id)).size).toBe(2);
});

test('what a person decided stays decided when the findings are made again', () => {
  const first = refresh(empty, found);
  const decided = toggle(toggle(first, first.marks[0]?.id ?? 0), first.marks[1]?.id ?? 0);
  const again = refresh(decided, found);
  expect(again.marks.map((mark) => mark.on)).toEqual([false, true]);
});

test('a found box that the person moved, made larger or switched is never changed or removed again', () => {
  const first = refresh(empty, found);
  const [one, two] = first.marks;
  const moved = move(first, one?.id ?? 0, 7, 3, size);
  const larger = resize(moved, two?.id ?? 0, 30, 5, size);
  const kept = larger.marks.map((mark) => ({ ...mark.box }));
  for (const later of [
    found,
    [],
    [found[0]].flatMap((finding) => (finding === undefined ? [] : [finding])),
  ]) {
    const again = refresh(larger, later);
    expect(again.marks.map((mark) => mark.box)).toEqual(kept);
    expect(again.marks.map((mark) => mark.id)).toEqual(larger.marks.map((mark) => mark.id));
  }
});

test('a new find on the place of a box that the person changed is dropped, not doubled', () => {
  const first = refresh(empty, found);
  const moved = move(first, first.marks[0]?.id ?? 0, 2, 1, size);
  const again = refresh(moved, found);
  expect(again.marks).toHaveLength(2);
});

test('a box that the person switched off is not switched on again by a later find', () => {
  const first = refresh(empty, found);
  const off = toggle(first, first.marks[0]?.id ?? 0);
  expect(refresh(off, found).marks[0]?.on).toBe(false);
});

test('boxes by hand survive new findings and automatic ones can only be switched off', () => {
  const hand = addHand(refresh(empty, found), { x: 0, y: 0, w: 10, h: 10 });
  const again = refresh(hand, []);
  expect(again.marks.map((mark) => mark.sort)).toEqual(['hand']);
  const auto = refresh(empty, found);
  expect(remove(auto, auto.marks[0]?.id ?? 0).marks).toHaveLength(2);
  const handId = hand.marks.at(-1)?.id ?? 0;
  expect(remove(hand, handId).marks).toHaveLength(2);
});

test('moving and resizing keep the box inside the picture', () => {
  const state = addHand(empty, { x: 390, y: 290, w: 10, h: 10 });
  const id = state.marks[0]?.id ?? 0;
  expect(move(state, id, 50, 50, size).marks[0]?.box).toEqual({ x: 390, y: 290, w: 10, h: 10 });
  expect(move(state, id, -500, -500, size).marks[0]?.box).toEqual({ x: 0, y: 0, w: 10, h: 10 });
  expect(resize(state, id, 500, 500, size).marks[0]?.box).toEqual({ x: 0, y: 0, w: 400, h: 300 });
  expect(resize(state, id, -50, -50, size).marks[0]?.box.w).toBe(1);
});

test('found places are painted wider than the text and boxes by hand as drawn', () => {
  const state = addHand(refresh(empty, found), { x: 200, y: 100, w: 30, h: 30 });
  const boxes = toCover(state, size);
  expect(boxes).toHaveLength(2);
  expect(boxes[0]).toEqual({ x: 4, y: 4, w: 112, h: 32 });
  expect(boxes[1]).toEqual({ x: 200, y: 100, w: 30, h: 30 });
  expect(toCover(refresh(empty, found), { width: 50, height: 50 })[0]).toEqual({
    x: 4,
    y: 4,
    w: 46,
    h: 32,
  });
});

test('a place to look at is not covered until it is switched on', () => {
  const state = refresh(empty, [], [lookMark({ x: 0, y: 0, w: 20, h: 10 }, 'unread')]);
  expect(toCover(state, size)).toEqual([]);
  expect(toCover(toggle(state, state.marks[0]?.id ?? 0), size)).toHaveLength(1);
});

test('every change can be undone and done again, and nothing changes nothing', () => {
  const one = change(fresh, addHand(empty, { x: 0, y: 0, w: 5, h: 5 }));
  expect(one.past).toHaveLength(1);
  expect(change(one, one.now)).toBe(one);
  const two = change(one, toggle(one.now, one.now.marks[0]?.id ?? 0));
  expect(undo(two).now.marks[0]?.on).toBe(true);
  expect(redo(undo(two)).now.marks[0]?.on).toBe(false);
  expect(undo(fresh)).toBe(fresh);
  expect(redo(fresh)).toBe(fresh);
  expect(change(undo(two), addHand(empty, { x: 1, y: 1, w: 5, h: 5 })).future).toEqual([]);
});

test('the history is cut at a hundred steps', () => {
  let history = fresh;
  for (let at = 0; at < 130; at++) {
    history = change(history, addHand(history.now, { x: at, y: 0, w: 5, h: 5 }));
  }
  expect(history.past).toHaveLength(100);
});

test('a small box of the person does not keep a larger find from being covered', () => {
  const drawnSmall = addHand(empty, { x: 12, y: 12, w: 20, h: 10 });
  const again = refresh(drawnSmall, found);
  const mail = again.marks.filter((mark) => mark.sort === 'mail');
  expect(mail).toHaveLength(1);
  expect(mail[0]?.on).toBe(true);
});

test('a find under a box of the person stays, and is there when the box is removed', () => {
  const drawnLarge = addHand(refresh(empty, found), { x: 0, y: 0, w: 200, h: 40 });
  const named = refresh(drawnLarge, mailAndName);
  expect(named.marks.filter((mark) => mark.sort === 'mail')).toHaveLength(1);
  const hand = named.marks.find((mark) => mark.sort === 'hand');
  const without = remove(named, hand?.id ?? 0);
  const mail = without.marks.filter((mark) => mark.sort === 'mail');
  expect(mail.map((mark) => mark.on)).toEqual([true]);
});

test.each([
  [
    'moved away',
    (state: ReturnType<typeof refresh>, id: number) => move(state, id, 250, 200, size),
  ],
  ['switched off', (state: ReturnType<typeof refresh>, id: number) => toggle(state, id)],
])(
  'a large box of the person that is %s after a name was typed leaves the covers',
  (_how, change) => {
    const drawnLarge = addHand(refresh(empty, found), { x: 0, y: 0, w: 200, h: 40 });
    const named = refresh(drawnLarge, mailAndName);
    const hand = named.marks.find((mark) => mark.sort === 'hand');
    const after = change(named, hand?.id ?? 0);
    expect(after.marks.some((mark) => mark.sort === 'mail' && mark.on)).toBe(true);
  },
);

test('a found box that was made larger over another and then smaller leaves the other covered', () => {
  const two: Finding[] = [
    { kind: 'mail', box: { x: 10, y: 10, w: 100, h: 20 }, sure: true },
    { kind: 'phone', box: { x: 10, y: 60, w: 100, h: 20 }, sure: true },
  ];
  const first = refresh(empty, two);
  const id = first.marks[0]?.id ?? 0;
  const larger = resize(first, id, 60, 80, size);
  const named = refresh(larger, two);
  const smaller = resize(named, id, -60, -80, size);
  expect(smaller.marks.filter((mark) => mark.sort === 'phone' && mark.on)).toHaveLength(1);
  expect(named.marks.filter((mark) => mark.sort === 'mail')).toHaveLength(1);
});

test('a found box that the person moved away is not brought back on its old place', () => {
  const first = refresh(empty, found);
  const moved = move(first, first.marks[0]?.id ?? 0, 200, 100, size);
  const again = refresh(moved, found);
  expect(again.marks.filter((mark) => mark.sort === 'mail')).toHaveLength(1);
  expect(again.marks.find((mark) => mark.sort === 'mail')?.box.x).toBe(210);
});

function paintedPixels(state: ReturnType<typeof refresh>): Set<number> {
  const set = new Set<number>();
  for (const box of toCover(state, size)) {
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) {
        set.add(y * size.width + x);
      }
    }
  }
  return set;
}

test.each([
  ['as tall as the text over 88 percent of it', { x: 10, y: 10, w: 88, h: 20 }],
  ['over 85 percent of it', { x: 4, y: 4, w: 95, h: 32 }],
  ['over 92 percent of it', { x: 4, y: 4, w: 103, h: 32 }],
  ['over 97 percent of it', { x: 4, y: 4, w: 108, h: 32 }],
  ['over the text but not its margin', { x: 10, y: 10, w: 100, h: 20 }],
  ['over the whole of it and more', { x: 0, y: 0, w: 200, h: 60 }],
])('typing a name takes no painted pixel away: a box of the person %s', (_name, box) => {
  const before = addHand(refresh(empty, found), box);
  const after = refresh(before, mailAndName);
  const now = paintedPixels(after);
  expect([...paintedPixels(before)].filter((pixel) => !now.has(pixel))).toEqual([]);
});

test('a place to look at that was switched on does not keep a typed name from being added', () => {
  const look = refresh(empty, [], [lookMark({ x: 10, y: 10, w: 100, h: 20 }, 'unread')]);
  const on = toggle(look, look.marks[0]?.id ?? 0);
  const name: Finding = {
    kind: 'name',
    box: { x: 10, y: 10, w: 115, h: 20 },
    sure: true,
    word: 'aisha',
  };
  expect(refresh(on, [name]).marks.map((mark) => mark.sort)).toEqual(['unread', 'name']);
});

test('a find that grew beyond the box the person switched off is shown again', () => {
  const first = refresh(empty, found);
  const off = toggle(first, first.marks[0]?.id ?? 0);
  const grown: Finding = { kind: 'mail', box: { x: 10, y: 10, w: 115, h: 20 }, sure: true };
  expect(refresh(off, [grown]).marks.map((mark) => mark.on)).toEqual([false, true]);
});
