import { area, type Box, join, overlap } from './geometry.ts';
import type { Line, Word } from './passes.ts';

const kinds = ['token', 'card', 'iban', 'mail', 'phone', 'home', 'name'] as const;
export type Kind = (typeof kinds)[number];

/** `sure` is false when the text looks like the kind but fails a check, such as a checksum. Those are shown, not covered. */
export type Finding = {
  readonly kind: Kind;
  readonly box: Box;
  readonly sure: boolean;
  readonly word?: string;
};

type Span = { readonly start: number; readonly end: number; readonly sure: boolean };
type Entry = { readonly word: Word; readonly start: number; readonly end: number };

const prefixes: readonly RegExp[] = [
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/g,
  /\b(?:AKIA|ASIA|ABIA|ACCA|A3T[A-Z0-9])[A-Z0-9]{14,}/g,
  /\b[sr]k_(?:live|test|prod)_[A-Za-z0-9]{10,}/g,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g,
  /\bxapp-[\w-]{10,}/g,
  /\bglpat-[\w-]{15,}/g,
  /\bnpm_[A-Za-z0-9]{30,}/g,
  /\bAIza[\w-]{30,}/g,
  /\bey[A-Za-z0-9_-]{10,}\.(?:ey)?[A-Za-z0-9_-]{10,}/g,
  /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g,
  /\bSG\.[\w-]{16,}/g,
  /\bhf_[A-Za-z]{30,}/g,
  /\bpypi-[\w-]{30,}/g,
  /\bdop_v1_[a-f0-9]{30,}/g,
  /\bshpat_[a-f0-9]{20,}/g,
  /\bSK[0-9a-f]{32}\b/g,
  /hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9+/]{20,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
];

const labelled = [
  /\bBearer\s+([A-Za-z0-9._~+/=-]{16,})/g,
  /(?:key|token|secret|passw(?:or)?d|pwd|credential|auth)[\w.-]*\s*[:=]\s*["']?([^\s"']{8,})/gi,
  /:\/\/[^/\s:@]+:([^@\s]{4,})@/g,
];

const mailPattern =
  /[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9-]+(?:\s?\.\s?[A-Za-z0-9-]+)*\s?\.\s?[A-Za-z]{2,}/g;
const looksLikeMail = /\S*[A-Za-z0-9]@[A-Za-z0-9]\S*/g;
const homes = [
  /\/(?:Users|home)\/[^/\s]+/g,
  /[A-Za-z]:\\Users\\[^\\\s]+/g,
  /\b[a-z_][\w.-]*@[A-Za-z][\w-]*(?:\.[\w-]+)*(?=[:\s~$#]|$)/g,
];
const phones = [
  /(?:\+|\b00)\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){2,5}\d{2,4}/g,
  /\(\d{3}\)\s?\d{3}[\s.-]\d{4}/g,
  /\b0\d{1,3}[\s-]\d{6,8}\b/g,
];
const labels =
  /^\W*(?:from|to|cc|bcc|author|authors|reviewed-by|signed-off-by|committer|assignee|account holder|holder|name|user|owner|sender|reply-to|contact|attn)\b[^A-Za-z]{0,3}/i;
const greeting = /^\W*(?:hi|hello|hey|dear|hoi|beste|dag|hallo)\s+/i;
const closing =
  /^\W*(?:regards|kind regards|best regards|thanks|cheers|best|groet|groeten|mvg)\W*$/i;
const particles = new Set([
  'de',
  'van',
  'der',
  'den',
  'ter',
  'te',
  'von',
  'la',
  'le',
  'du',
  'da',
  'di',
]);
const generic = new Set([
  'info',
  'admin',
  'support',
  'noreply',
  'sales',
  'contact',
  'hello',
  'mail',
  'team',
  'office',
  'billing',
  'reply',
  'root',
  'user',
]);

function spans(text: string, pattern: RegExp, group = 0): Span[] {
  return [...text.matchAll(pattern)].flatMap((found) => {
    const value = found[group];
    if (value === undefined || found.index === undefined) {
      return [];
    }
    const start = found.index + (group === 0 ? 0 : found[0].indexOf(value));
    return [{ start, end: start + value.length, sure: true }];
  });
}

export function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let at = digits.length - 1; at >= 0; at--) {
    let value = Number(digits[at]);
    if (double) {
      value *= 2;
      value -= value > 9 ? 9 : 0;
    }
    sum += value;
    double = !double;
  }
  return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0;
}

export function mod97(compact: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) {
    return false;
  }
  const moved = `${compact.slice(4)}${compact.slice(0, 4)}`.replace(/[A-Z]/g, (letter) =>
    String(letter.charCodeAt(0) - 55),
  );
  let rest = 0;
  for (const digit of moved) {
    rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

function entropy(text: string): number {
  const counts = new Map<string, number>();
  for (const letter of text) {
    counts.set(letter, (counts.get(letter) ?? 0) + 1);
  }
  return -[...counts.values()].reduce(
    (sum, count) => sum + (count / text.length) * Math.log2(count / text.length),
    0,
  );
}

function digitsOf(text: string): string {
  return text.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/\D/g, '');
}

function numbers(text: string): Span[] {
  const found: Span[] = [];
  for (const match of text.matchAll(/(?<!\w)\d[\dOoIl| -]{11,21}\d(?!\w)/g)) {
    const raw = match[0].trimEnd();
    const index = match.index ?? 0;
    const digits = digitsOf(raw);
    if (luhn(digits)) {
      found.push({ start: index, end: index + raw.length, sure: true });
    } else if (/^\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{1,7}$/.test(raw)) {
      found.push({ start: index, end: index + raw.length, sure: false });
    }
  }
  return found;
}

function ibans(text: string): Span[] {
  const found: Span[] = [];
  for (const match of text.matchAll(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{2,4}){3,8}\b/g)) {
    const compact = match[0].replaceAll(' ', '');
    const index = match.index ?? 0;
    let length = compact.length;
    while (length >= 15 && !mod97(compact.slice(0, length))) {
      length--;
    }
    if (length >= 15) {
      found.push({ start: index, end: index + match[0].length, sure: true });
    } else if (compact.length >= 15) {
      found.push({ start: index, end: index + match[0].length, sure: false });
    }
  }
  return found;
}

function phoneSpans(text: string): Span[] {
  return phones
    .flatMap((pattern) => spans(text, pattern))
    .filter(({ start, end }) => {
      const count = text.slice(start, end).replace(/\D/g, '').length;
      return count >= 9 && count <= 15;
    });
}

function hexShare(text: string): number {
  return (text.match(/[0-9a-fA-F]/g)?.length ?? 0) / text.length;
}

function generics(text: string): Span[] {
  return [...text.matchAll(/[A-Za-z0-9_+/=.-]{24,}/g)]
    .filter(
      ([word]) =>
        !/^[0-9a-fA-F]+$/.test(word) &&
        /\d/.test(word) &&
        /[A-Za-z]/.test(word) &&
        !/^\/|\/.*\/.*\/|^https?:/.test(word) &&
        entropy(word) >= 4 &&
        hexShare(word) < 0.9,
    )
    .map((found) => ({
      start: found.index ?? 0,
      end: (found.index ?? 0) + found[0].length,
      sure: true,
    }));
}

function entries(line: Line): { text: string; items: Entry[] } {
  let text = '';
  const items: Entry[] = [];
  for (const word of line.words) {
    text += text === '' ? '' : ' ';
    items.push({ word, start: text.length, end: text.length + word.text.length });
    text += word.text;
  }
  return { text, items };
}

function boxOf(items: readonly Entry[], span: Span): Box | undefined {
  const touched = items.filter((item) => item.start < span.end && item.end > span.start);
  return touched.length === 0 ? undefined : join(touched.map((item) => item.word.box));
}

type Raw = { kind: Kind; span: Span };

function byLine(text: string): Raw[] {
  const out: Raw[] = [];
  const add = (kind: Kind, list: readonly Span[]) =>
    out.push(...list.map((span) => ({ kind, span })));
  add('token', [
    ...prefixes.flatMap((pattern) => spans(text, pattern)),
    ...labelled.flatMap((pattern) => spans(text, pattern, 1)),
    ...generics(text),
  ]);
  add('mail', spans(text, mailPattern));
  add('card', numbers(text));
  add('iban', ibans(text));
  add('phone', phoneSpans(text));
  add(
    'home',
    homes.flatMap((pattern) => spans(text, pattern)),
  );
  return out;
}

function capitalised(word: string): boolean {
  return /^\p{Lu}[\p{L}'’-]{1,}$/u.test(word.replace(/[,;:.]+$/, ''));
}

/** The words after a label such as "From:" that look like a name, up to a bracket or a mark of punctuation. */
function nameAfter(items: readonly Entry[], text: string, from: number): Entry[] {
  const taken: Entry[] = [];
  for (const item of items.filter((entry) => entry.start >= from)) {
    const plain = item.word.text;
    if (/[<@(\d=]/.test(plain)) {
      break;
    }
    if (capitalised(plain) || (taken.length > 0 && particles.has(plain.toLowerCase()))) {
      taken.push(item);
    } else {
      break;
    }
    if (/[,;]$/.test(plain)) {
      break;
    }
  }
  while (taken.length > 0 && particles.has(taken.at(-1)?.word.text.toLowerCase() ?? '')) {
    taken.pop();
  }
  return text === '' ? [] : taken;
}

function plainWord(text: string): string {
  return text.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
}

function namesFromMail(text: string): string[] {
  return [...text.matchAll(mailPattern)].flatMap((found) => {
    const local = found[0].split('@')[0] ?? '';
    return local
      .split(/[._+-]/)
      .map((part) => part.toLowerCase())
      .filter((part) => /^\p{L}{3,}$/u.test(part) && !generic.has(part));
  });
}

export type Options = { readonly names: readonly string[] };

/** Everything in the lines that looks like one of the kinds. Names are found from labels, from mail addresses, and from the list. */
export function find(lines: readonly Line[], options: Options = { names: [] }): Finding[] {
  const found: Finding[] = [];
  const known = new Set(
    options.names
      .flatMap((name) => name.split(/\s+/).map(plainWord))
      .filter((word) => word.length >= 2),
  );
  const parsed = lines.map((line) => ({ line, ...entries(line) }));
  const claimed: Box[] = [];
  const push = (kind: Kind, box: Box | undefined, sure: boolean, word?: string) => {
    if (box !== undefined) {
      found.push(word === undefined ? { kind, box, sure } : { kind, box, sure, word });
    }
  };
  for (const [index, { text, items }] of parsed.entries()) {
    for (const { kind, span } of byLine(text)) {
      push(kind, boxOf(items, span), span.sure);
    }
    for (const match of text.matchAll(looksLikeMail)) {
      const span = {
        start: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
        sure: false,
      };
      const box = boxOf(items, span);
      if (
        box !== undefined &&
        !found.some((one) => one.kind === 'mail' && overlap(one.box, box) > 0)
      ) {
        push('mail', box, false);
      }
    }
    for (const word of namesFromMail(text)) {
      known.add(word);
    }
    for (const home of text.matchAll(
      /(?:\/(?:Users|home)\/|\\Users\\)([\p{L}][\w.-]+)|\b([a-z_][\w.-]*)@[A-Za-z][\w.-]*(?=[:\s~$#]|$)/gu,
    )) {
      const user = plainWord(home[1] ?? home[2] ?? '');
      if (user.length >= 3 && !generic.has(user)) {
        known.add(user);
      }
    }
    const label = labels.exec(text);
    const after = label === null ? -1 : label[0].length;
    const greet = greeting.exec(text);
    const previous = parsed[index - 1]?.text ?? '';
    const afterClosing = closing.test(previous) ? 0 : -1;
    const start = after >= 0 ? after : greet !== null ? greet[0].length : afterClosing;
    if (start >= 0) {
      const chosen = nameAfter(items, text, start);
      for (const item of chosen) {
        known.add(plainWord(item.word.text));
      }
      for (const item of chosen) {
        push('name', item.word.box, true, plainWord(item.word.text));
        claimed.push(item.word.box);
      }
    }
  }
  for (const [first, next] of parsed.flatMap((one, at) =>
    parsed[at + 1] === undefined ? [] : [[one, parsed[at + 1]] as const],
  )) {
    const last = first.items.at(-1);
    const head = next?.items[0];
    if (last === undefined || head === undefined || last.word.text.length < 20) {
      continue;
    }
    const alone = byLine(last.word.text).some((raw) => raw.kind === 'token' && raw.span.sure);
    if (
      alone &&
      /^[\w+/=.-]{6,}$/.test(head.word.text) &&
      (/\d/.test(head.word.text) || (/[a-z]/.test(head.word.text) && /[A-Z]/.test(head.word.text)))
    ) {
      push('token', head.word.box, true);
    }
  }
  for (const { items } of parsed) {
    for (const item of items) {
      if (
        known.has(plainWord(item.word.text)) &&
        !claimed.some((box) => overlap(box, item.word.box) > 0.5 * area(item.word.box))
      ) {
        push('name', item.word.box, true, plainWord(item.word.text));
      }
    }
  }
  return dedupe(found);
}

const rank = new Map<Kind, number>(kinds.map((kind, at) => [kind, at]));

/** One box per place: the stronger kind and the surer finding win. */
export function dedupe(found: readonly Finding[]): Finding[] {
  const order = [...found].sort(
    (one, other) =>
      Number(other.sure) - Number(one.sure) ||
      (rank.get(one.kind) ?? 0) - (rank.get(other.kind) ?? 0),
  );
  const kept: Finding[] = [];
  for (const finding of order) {
    if (
      !kept.some(
        (other) =>
          overlap(other.box, finding.box) > 0.5 * Math.min(area(other.box), area(finding.box)),
      )
    ) {
      kept.push(finding);
    }
  }
  return kept.sort((one, other) => one.box.y - other.box.y || one.box.x - other.box.x);
}
