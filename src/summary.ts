import type { Box } from './geometry.ts';
import type { Finding, Kind } from './kinds.ts';
import type { Mark, Size } from './model.ts';

const names: Readonly<Record<Kind | 'hand', readonly [string, string]>> = {
  mail: ['mail address', 'mail addresses'],
  token: ['token', 'tokens'],
  card: ['card number', 'card numbers'],
  iban: ['IBAN', 'IBANs'],
  phone: ['phone number', 'phone numbers'],
  home: ['user path', 'user paths'],
  name: ['name', 'names'],
  hand: ['box by hand', 'boxes by hand'],
};

const order: readonly (Kind | 'hand')[] = [
  'token',
  'card',
  'iban',
  'mail',
  'phone',
  'home',
  'name',
  'hand',
];

export function count(amount: number, one: string, many: string): string {
  return `${amount} ${amount === 1 ? one : many}`;
}

export function covered(marks: readonly Mark[]): string {
  const parts = order.flatMap((sort) => {
    const amount = marks.filter((mark) => mark.on && mark.sort === sort).length;
    const [one, many] = names[sort];
    return amount === 0 ? [] : [count(amount, one, many)];
  });
  return parts.length === 0 ? 'Nothing covered' : parts.join(', ');
}

export function place(box: Box, size: Size): string {
  const x = (box.x + box.w / 2) / size.width;
  const y = (box.y + box.h / 2) / size.height;
  const row = y < 1 / 3 ? 'top' : y > 2 / 3 ? 'bottom' : 'middle';
  const column = x < 1 / 3 ? 'left' : x > 2 / 3 ? 'right' : 'centre';
  return row === 'middle' && column === 'centre' ? 'middle' : `${row} ${column}`;
}

export function looks(marks: readonly Mark[], size: Size): string | undefined {
  const open = marks.filter((mark) => mark.auto && !mark.on);
  const first = open[0];
  if (first === undefined) {
    return undefined;
  }
  const unsure = open.filter((mark) => mark.sort === 'unsure').length;
  const unread = open.filter((mark) => mark.sort === 'unread').length;
  const other = open.length - unsure - unread;
  const parts = [
    ...(unsure > 0 ? [count(unsure, 'word read with doubt', 'words read with doubt')] : []),
    ...(unread > 0
      ? [count(unread, 'place with text and no reading', 'places with text and no reading')]
      : []),
    ...(other > 0
      ? [count(other, 'find that did not pass its check', 'finds that did not pass their check')]
      : []),
  ];
  return `${parts.join(', ')}, first ${place(first.box, size)}`;
}

export function label(mark: Mark): string {
  if (mark.sort === 'unsure') {
    return 'Word read with doubt';
  }
  if (mark.sort === 'unread') {
    return 'Text, not read';
  }
  const [one] = names[mark.sort];
  return mark.auto && !mark.on ? `${one}, unchecked` : one.charAt(0).toUpperCase() + one.slice(1);
}

export type Outcome = {
  readonly bare: boolean;
  readonly flat: boolean;
  readonly left: readonly Finding[];
  readonly read: boolean;
};

/** What the check of the written file found. It names what is left and never says that the picture is safe. */
export function reread(
  outcome: Outcome,
  size: Size,
): { readonly text: string; readonly bad: boolean } {
  if (!outcome.bare) {
    return { text: 'The file holds more than pixels', bad: true };
  }
  if (!outcome.flat) {
    return { text: 'A covered place is not one colour', bad: true };
  }
  if (!outcome.read) {
    return { text: 'The reader was not available, the file was not read again', bad: true };
  }
  const first = outcome.left[0];
  if (first !== undefined) {
    return {
      text: `${count(outcome.left.length, 'place', 'places')} still readable, first ${place(first.box, size)}`,
      bad: true,
    };
  }
  return { text: 'Nothing of the kinds above is left', bad: false };
}
