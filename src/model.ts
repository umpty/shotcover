import { area, type Box, equal, grow, overlap } from './geometry.ts';
import type { Finding, Kind } from './kinds.ts';

type Sort = Kind | 'hand' | 'unsure' | 'unread';

export type Mark = {
  readonly id: number;
  readonly box: Box;
  readonly sort: Sort;
  readonly on: boolean;
  readonly auto: boolean;
  /** The person decided something about this mark. The program never changes or removes it again. */
  readonly touched?: boolean;
  readonly word?: string;
};

export type State = { readonly marks: readonly Mark[]; readonly next: number };
export type Size = { readonly width: number; readonly height: number };

export const empty: State = { marks: [], next: 1 };

function replace(state: State, id: number, change: (mark: Mark) => Mark): State {
  return { ...state, marks: state.marks.map((mark) => (mark.id === id ? change(mark) : mark)) };
}

export function toggle(state: State, id: number): State {
  return replace(state, id, (mark) => ({ ...mark, on: !mark.on, touched: true }));
}

export function remove(state: State, id: number): State {
  return { ...state, marks: state.marks.filter((mark) => mark.id !== id || mark.auto) };
}

export function addHand(state: State, box: Box): State {
  const mark: Mark = { id: state.next, box, sort: 'hand', on: true, auto: false };
  return { marks: [...state.marks, mark], next: state.next + 1 };
}

function clamp(box: Box, size: Size): Box {
  const w = Math.min(Math.max(1, box.w), size.width);
  const h = Math.min(Math.max(1, box.h), size.height);
  return {
    x: Math.min(Math.max(0, box.x), size.width - w),
    y: Math.min(Math.max(0, box.y), size.height - h),
    w,
    h,
  };
}

export function move(state: State, id: number, dx: number, dy: number, size: Size): State {
  return replace(state, id, (mark) => ({
    ...mark,
    touched: true,
    box: clamp({ ...mark.box, x: mark.box.x + dx, y: mark.box.y + dy }, size),
  }));
}

export function resize(state: State, id: number, dw: number, dh: number, size: Size): State {
  return replace(state, id, (mark) => ({
    ...mark,
    touched: true,
    box: clamp({ ...mark.box, w: mark.box.w + dw, h: mark.box.h + dh }, size),
  }));
}

function overlaps(one: Box, other: Box): boolean {
  return overlap(one, other) > 0.5 * Math.min(area(one), area(other));
}

/** New findings replace the old automatic marks. What the person did to a mark is never changed again, and a new find that lies on such a mark is dropped. */
export function refresh(
  state: State,
  found: readonly Finding[],
  extra: readonly Mark[] = [],
): State {
  const kept = state.marks.filter((mark) => !mark.auto || mark.touched === true);
  let next = state.next;
  const fresh: Mark[] = [
    ...found.map(
      (finding): Mark => ({
        id: 0,
        box: finding.box,
        sort: finding.kind,
        on: finding.sure,
        auto: true,
        ...(finding.word === undefined ? {} : { word: finding.word }),
      }),
    ),
    ...extra,
  ]
    .filter((mark) => !kept.some((one) => overlaps(one.box, mark.box)))
    .map((mark) => ({ ...mark, id: next++ }));
  return { marks: [...kept, ...fresh], next };
}

export function lookMark(box: Box, sort: 'unsure' | 'unread'): Mark {
  return { id: 0, box, sort, on: false, auto: true };
}

/** The box that is painted for a mark: found places wider than the text, boxes by hand as drawn. */
export function painted(mark: Mark, size: Size): Box {
  return mark.auto
    ? grow(mark.box, Math.max(3, Math.round(mark.box.h * 0.3)), size.width, size.height)
    : mark.box;
}

export function toCover(state: State, size: Size): Box[] {
  return state.marks.filter((mark) => mark.on).map((mark) => painted(mark, size));
}

export type History = {
  readonly now: State;
  readonly past: readonly State[];
  readonly future: readonly State[];
};

export const fresh: History = { now: empty, past: [], future: [] };

export function change(history: History, now: State): History {
  return equalState(history.now, now)
    ? history
    : { now, past: [...history.past.slice(-99), history.now], future: [] };
}

function equalState(one: State, other: State): boolean {
  return (
    one.marks.length === other.marks.length &&
    one.marks.every((mark, at) => {
      const that = other.marks[at];
      return (
        that !== undefined &&
        mark.id === that.id &&
        mark.on === that.on &&
        equal(mark.box, that.box)
      );
    })
  );
}

export function undo(history: History): History {
  const before = history.past.at(-1);
  return before === undefined
    ? history
    : { now: before, past: history.past.slice(0, -1), future: [history.now, ...history.future] };
}

export function redo(history: History): History {
  const [after, ...rest] = history.future;
  return after === undefined
    ? history
    : { now: after, past: [...history.past, history.now], future: rest };
}
