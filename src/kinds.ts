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

const secretWords =
  'key|token|secret|passw(?:or)?d|pwd|passcode|credential|auth(?!or)|session|sid|wachtwoord|passwort|mot de passe|contra(?:se)wa|geheim';

const labelled = [
  /\bBearer\s+([A-Za-z0-9._~+/=-]{16,})/g,
  /\bBasic\s+([A-Za-z0-9+/=]{12,})/g,
  new RegExp(
    `(?<![\\p{L}])(?:${secretWords})(?!\\w*(?:error|exception))[\\w.-]*["'‘’“”]?(?:\\s+\\w+){0,3}?\\s*[:=]\\s*["'‘’“”]?([^\\s"'‘’“”]{6,})`,
    'giu',
  ),
  /(?:passw(?:or)?d|passcode|wachtwoord|passwort)\s+(?:is\s+)?(?=\S*\d)(\S{6,})/gi,
  /(?:passcode|backup codes?|recovery codes?|verification code|code)\s+(\d{3,4}(?:[ -]\d{3,4})+)/gi,
  /\b((?:[a-z0-9]{4}-){3}[a-z0-9]{4})\b/g,
  /:\/\/[^/\s:@]+:([^@\s]{4,})@/g,
];

const labelOnly = new RegExp(`^\\W*(?:[\\w ]{0,20}(?:${secretWords}|code|codes))\\W*$`, 'i');
const labelEnd = new RegExp(
  `(?<![\\p{L}])(?:${secretWords})[\\w.-]*["'‘’“”]?\\s*[:=]\\s*["'‘’“”]?$`,
  'iu',
);
const nameLabelOnly =
  /^\W*(?:full name|name|naam|nom|nombre|client|customer|klant|contact|account holder|holder|owner|bill to|billed to|ship to|aan|an|von)\W*$/i;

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
  /\b0\d{1,3}[\s.-]?\d{2,4}(?:[\s.-]?\d{2,4}){1,3}\b/g,
  /\b\d{3}[-.]\d{3}[-.]\d{4}\b/g,
];
const labels =
  /^\W*(?:from|to|cc|bcc|author|authors|reviewed-by|signed-off-by|committer|assignees?|account holder|holder|name|user|owner|sender|reply-to|contact|attn|created by|opened by|bill to|billed to|ship to|client|customer|klant|naam|aan|an|von|de|para|nom|titulaire|inhaber|invoice to|cardholder)\b[^\p{L}]{0,3}/iu;
const greeting =
  /^\W*(?:hi|hello|hey|dear|hoi|beste|geachte|dag|hallo|hola|estimad[oa]|bonjour|sehr geehrte[r]?(?: frau| herr)?|dear (?:mr|ms|mrs|dr)\.?|mevrouw|meneer|madame|monsieur|frau|herr|mr|ms|mrs)\s+/iu;
const closing =
  /^\W*(?:regards|kind regards|best regards|warm regards|sincerely|thanks|thank you|cheers|best|groet|groeten|met vriendelijke groet|mvg|mit freundlichen gr(?:ü|u)(?:ß|ss)en|cordialement|saludos|love)\W*$/iu;
const leadIn =
  /\b(?:signed in as|logged in as|welcome back,?|account manager|manager|opened by|created by|reported by|assigned to|reviewed by|submitted by|sent by|posted by|trusted contact:?|dr\.?|mr\.?|mrs\.?|ms\.?|mevrouw|meneer|frau|herr|madame|monsieur)\s+/giu;
const chatLine =
  /^(?:@?\p{Lu}[\p{L}'’-]+ ){0,2}@?\p{Lu}[\p{L}'’-]+ (?:\d{1,2}:\d{2}|today|yesterday)\b/u;
const stops = new Set([
  'the',
  'and',
  'for',
  'from',
  'with',
  'please',
  'thanks',
  'thank',
  'hello',
  'dear',
  'regards',
  'kind',
  'best',
  'sent',
  'subject',
  'date',
  're',
  'fwd',
  'cc',
  'bcc',
  'to',
  'hi',
  'hey',
  'you',
  'your',
  'our',
  'can',
  'call',
  'pay',
  'send',
  'see',
  'note',
  'email',
  'phone',
  'mobile',
  'address',
  'name',
  'client',
  'customer',
  'account',
  'invoice',
  'bill',
  'total',
  'tel',
  'signed',
  'user',
  'owner',
  'contact',
  'let',
  'like',
  'last',
  'left',
  'list',
  'link',
  'log',
  'line',
  'late',
  'later',
  'look',
  'lead',
  'less',
]);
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
      found.push({ start: index, end: index + raw.length, sure: true });
    }
  }
  return found;
}

/** IBANs. A mistake of the reader in one digit breaks the check, so a string of this form is covered all the same. */
function ibans(text: string): Span[] {
  const found: Span[] = [];
  for (const match of text.matchAll(/\b[A-Z]{2}[\dOl]{2}(?: ?[A-Z0-9]{2,4}){3,8}\b/g)) {
    const compact = match[0].replaceAll(' ', '');
    if (compact.length >= 15) {
      found.push({
        start: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
        sure: true,
      });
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

/** Which words of a line a span touches: the first and the last. */
function rangeOf(items: readonly Entry[], span: Span): readonly [number, number] | undefined {
  let from = -1;
  let to = -1;
  for (const [at, item] of items.entries()) {
    if (item.start < span.end && item.end > span.start) {
      from = from < 0 ? at : from;
      to = at;
    }
  }
  return from < 0 ? undefined : [from, to];
}

type Raw = { kind: Kind; span: Span };

function byLine(text: string): Raw[] {
  const out: Raw[] = [];
  const add = (kind: Kind, list: readonly Span[]) =>
    out.push(...list.map((span) => ({ kind, span })));
  add('token', [
    ...prefixes.flatMap((pattern) => spans(text, pattern)),
    ...labelled.flatMap((pattern) => spans(text, pattern, pattern.source.includes('(') ? 1 : 0)),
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
  const plain = word.replace(/[,;:.]+$/, '');
  return /^\p{Lu}[\p{L}'’-]{1,}$/u.test(plain) || (/^\p{Lu}$/u.test(plain) && /\.$/.test(word));
}

/** The words after a label such as "From:" that look like a name, up to a bracket or a mark of punctuation. */
function nameAfter(items: readonly Entry[], from: number): Entry[] {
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
  return taken;
}

function plainWord(text: string): string {
  return text
    .toLowerCase()
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')
    .replace(/['’]s$/u, '');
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

type Hit = {
  readonly kind: Kind;
  readonly sure: boolean;
  readonly line: number;
  from: number;
  to: number;
  readonly word?: string;
};

const joiner = /[@._\-/+:=]/;

/** Whether the word beside a find is still part of it: a piece that the reader cut off. */
function continues(kind: Kind, inner: Word, outer: Word, outerFirst: boolean): boolean {
  const gap = outerFirst
    ? inner.box.x - (outer.box.x + outer.box.w)
    : outer.box.x - (inner.box.x + inner.box.w);
  const near = gap <= Math.max(inner.box.h, outer.box.h) * 1.1 && gap > -inner.box.h;
  if (!near || Math.abs(inner.box.y - outer.box.y) > inner.box.h * 0.6) {
    return false;
  }
  const edge = outerFirst
    ? joiner.test(outer.text.at(-1) ?? '') || joiner.test(inner.text[0] ?? '')
    : joiner.test(inner.text.at(-1) ?? '') || joiner.test(outer.text[0] ?? '');
  if (kind === 'mail' || kind === 'token' || kind === 'home') {
    return edge;
  }
  if (kind === 'iban' || kind === 'card' || kind === 'phone') {
    return /\d/.test(outer.text) && /^[\d()+.\-A-Z]{1,12}$/.test(outer.text);
  }
  return false;
}

function widen(hit: Hit, items: readonly Entry[]): void {
  if (hit.kind === 'name') {
    return;
  }
  for (;;) {
    const left = items[hit.from - 1];
    const first = items[hit.from];
    if (
      left !== undefined &&
      first !== undefined &&
      continues(hit.kind, first.word, left.word, true)
    ) {
      hit.from--;
    } else {
      break;
    }
  }
  for (;;) {
    const right = items[hit.to + 1];
    const last = items[hit.to];
    if (
      right !== undefined &&
      last !== undefined &&
      continues(hit.kind, last.word, right.word, false)
    ) {
      hit.to++;
    } else {
      break;
    }
  }
}

/** A word that reads like a piece of a key: letters and digits mixed, no plain word, no hash, no address. */
function random(text: string): boolean {
  return (
    text.length >= 8 &&
    /\d/.test(text) &&
    /\p{L}/u.test(text) &&
    !/^[0-9a-fA-F]+$/.test(text) &&
    !/[=@]|\/\/|^\//.test(text) &&
    entropy(text) >= 3.2
  );
}

/** A token that the reader cut in pieces: the pieces beside it on the line are part of it. */
function widenToken(hit: Hit, items: readonly Entry[]): void {
  for (const step of [-1, 1] as const) {
    for (;;) {
      const at = step === -1 ? hit.from : hit.to;
      const here = items[at];
      const next = items[at + step];
      if (
        here === undefined ||
        next === undefined ||
        !neighbour(here, next, 2) ||
        !random(next.word.text)
      ) {
        break;
      }
      if (step === -1) {
        hit.from--;
      } else {
        hit.to++;
      }
    }
  }
}

function continuation(text: string): boolean {
  const mixed = /\d/.test(text) || (/[a-z]/.test(text) && /[A-Z]/.test(text));
  return mixed && /^[\w+/=.\-\][@$|]{6,}$/.test(text);
}

function below(one: Word, other: Word): boolean {
  const drop = other.box.y - one.box.y;
  return drop > one.box.h * 0.5 && drop < one.box.h * 2.5;
}

function sameLine(one: Word, other: Word): boolean {
  return Math.abs(one.box.y + one.box.h / 2 - (other.box.y + other.box.h / 2)) < one.box.h * 0.6;
}

function neighbour(one: Entry, other: Entry, reach = 1.2): boolean {
  const gap =
    other.word.box.x >= one.word.box.x
      ? other.word.box.x - (one.word.box.x + one.word.box.w)
      : one.word.box.x - (other.word.box.x + other.word.box.w);
  return sameLine(one.word, other.word) && gap <= one.word.box.h * reach;
}

/** True for a word that can stand in a name. The reader often takes the capital I for a small l. */
function namelike(text: string): boolean {
  if (/[<@(\d=]/.test(text) || /[:=]$/.test(text) || stops.has(plainWord(text))) {
    return false;
  }
  return capitalised(text) || /^[l|][\p{Ll}]{2,}[,;.]?$/u.test(text);
}

/** How many words beside a name belong to it: one that can be a name, or a particle and the name after it. */
function joins(items: readonly Entry[], at: number, step: -1 | 1): number {
  const here = items[at];
  const next = items[at + step];
  if (here === undefined || next === undefined || !neighbour(here, next)) {
    return 0;
  }
  if (namelike(next.word.text)) {
    return 1;
  }
  const after = items[at + 2 * step];
  const particle = particles.has(next.word.text.toLowerCase());
  return particle && after !== undefined && neighbour(next, after) && namelike(after.word.text)
    ? 2
    : 0;
}

/** The reader cuts a row at a wide space. The index of the line that holds the value right of a label on the same row. */
function valueBeside(
  rows: readonly { readonly items: readonly Entry[] }[],
  label: number,
): number | undefined {
  const end = rows[label]?.items.at(-1)?.word;
  if (end === undefined) {
    return undefined;
  }
  let found: number | undefined;
  let nearest = end.box.h * 4;
  for (const [index, { items }] of rows.entries()) {
    const head = items[0]?.word;
    if (index === label || head === undefined || !sameLine(end, head)) {
      continue;
    }
    const gap = head.box.x - (end.box.x + end.box.w);
    const value = head.text.replace(/^["'‘’“”]+|["'‘’“”,;]+$/gu, '');
    if (gap >= 0 && gap <= nearest && value.length >= 6) {
      found = index;
      nearest = gap;
    }
  }
  return found;
}

/** Everything in the lines that looks like one of the kinds. Names are found from labels, from mail addresses, and from the list. */
export function find(lines: readonly Line[], options: Options = { names: [] }): Finding[] {
  const hits: Hit[] = [];
  const typed = options.names
    .flatMap((name) => name.split(/\s+/).map(plainWord))
    .filter((word) => word.length >= 2);
  const known = new Set(typed);
  const parsed = lines.map((line) => ({ line, ...entries(line) }));
  const add = (
    kind: Kind,
    line: number,
    from: number,
    to: number,
    sure: boolean,
    word?: string,
  ) => {
    hits.push(
      word === undefined ? { kind, sure, line, from, to } : { kind, sure, line, from, to, word },
    );
  };
  const spanHit = (kind: Kind, line: number, span: Span) => {
    const range = rangeOf(parsed[line]?.items ?? [], span);
    if (range !== undefined) {
      add(kind, line, range[0], range[1], span.sure);
    }
  };
  for (const [index, { text, items }] of parsed.entries()) {
    for (const { kind, span } of byLine(text)) {
      spanHit(kind, index, span);
    }
    for (const match of text.matchAll(looksLikeMail)) {
      const span = {
        start: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
        sure: false,
      };
      const range = rangeOf(items, span);
      if (
        range !== undefined &&
        !hits.some(
          (one) =>
            one.kind === 'mail' && one.line === index && one.from <= range[1] && range[0] <= one.to,
        )
      ) {
        add('mail', index, range[0], range[1], false);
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
      for (const item of nameAfter(items, start)) {
        known.add(plainWord(item.word.text));
        const at = items.indexOf(item);
        add('name', index, at, at, true, plainWord(item.word.text));
      }
    }
    for (const found of text.matchAll(leadIn)) {
      const from = (found.index ?? 0) + found[0].length;
      for (const item of nameAfter(items, from)) {
        known.add(plainWord(item.word.text));
        const at = items.indexOf(item);
        add('name', index, at, at, true, plainWord(item.word.text));
      }
    }
    if (chatLine.test(text)) {
      for (const [at, item] of items.entries()) {
        if (!capitalised(item.word.text.replace(/^@/, '')) || /\d/.test(item.word.text)) {
          break;
        }
        known.add(plainWord(item.word.text));
        add('name', index, at, at, true, plainWord(item.word.text));
      }
    }
    for (const [at, item] of items.entries()) {
      const value = /^\w*(?:owner|user|name|author|contact|sender|holder)\w*[=:](.+)$/i.exec(
        item.word.text,
      )?.[1];
      if (value !== undefined && /^\p{Lu}\p{L}+$/u.test(value)) {
        known.add(plainWord(value));
        add('name', index, at, at, true, plainWord(value));
      }
    }
    for (const [at, item] of items.entries()) {
      if (/^@\p{L}[\p{L}\d._-]{2,}$/u.test(item.word.text) && !/\.\w+$/.test(item.word.text)) {
        known.add(plainWord(item.word.text));
        add('name', index, at, at, true, plainWord(item.word.text));
      }
    }
    const beside = labelEnd.test(text) ? valueBeside(parsed, index) : undefined;
    if (beside !== undefined) {
      add('token', beside, 0, 0, true);
    }
    const below = parsed[index + 1];
    const first = items[0];
    const head = below?.items[0];
    if (
      below !== undefined &&
      first !== undefined &&
      head !== undefined &&
      items.length <= 4 &&
      head.word.box.y > first.word.box.y &&
      head.word.box.y - first.word.box.y < first.word.box.h * 4 &&
      Math.abs(head.word.box.x - first.word.box.x) < first.word.box.h * 8
    ) {
      if (labelOnly.test(text) && beside === undefined) {
        add('token', index + 1, 0, below.items.length - 1, true);
      } else if (nameLabelOnly.test(text)) {
        for (const item of nameAfter(below.items, 0)) {
          known.add(plainWord(item.word.text));
          const at = below.items.indexOf(item);
          add('name', index + 1, at, at, true, plainWord(item.word.text));
        }
      }
    }
  }
  for (const hit of hits) {
    const items = parsed[hit.line]?.items ?? [];
    widen(hit, items);
    if (hit.kind !== 'token' || !hit.sure) {
      continue;
    }
    widenToken(hit, items);
    const last = items.at(-1);
    const head = parsed[hit.line + 1]?.items[0];
    const length = items
      .slice(hit.from, hit.to + 1)
      .reduce((sum, item) => sum + item.word.text.length, 0);
    if (hit.to === items.length - 1 && length >= 20 && last !== undefined && head !== undefined) {
      if (below(last.word, head.word) && continuation(head.word.text)) {
        add('token', hit.line + 1, 0, 0, true);
      }
    }
  }
  for (const [index, { items }] of parsed.entries()) {
    for (const [at, item] of items.entries()) {
      const plain = plainWord(item.word.text);
      const joined = item.word.text.toLowerCase();
      const inside = typed.find((word) => word.length >= 3 && joined.includes(word));
      if (inside !== undefined) {
        add('name', index, at, at, true, inside);
      } else if (known.has(plain)) {
        add('name', index, at, at, true, plain);
      }
    }
  }
  const named = hits.filter((hit) => hit.kind === 'name');
  for (const hit of named) {
    const items = parsed[hit.line]?.items ?? [];
    for (const step of [-1, 1] as const) {
      let at = step === -1 ? hit.from : hit.to;
      for (;;) {
        const count = joins(items, at, step);
        if (count === 0) {
          break;
        }
        for (let taken = 0; taken < count; taken++) {
          at += step;
          add('name', hit.line, at, at, true, plainWord(items[at]?.word.text ?? ''));
        }
        if (/[,;:]$/.test(items[at]?.word.text ?? '')) {
          break;
        }
      }
    }
  }
  const found: Finding[] = hits.flatMap((hit) => {
    const items = parsed[hit.line]?.items ?? [];
    const picked = items.slice(hit.from, hit.to + 1);
    if (picked.length === 0) {
      return [];
    }
    const box = join(picked.map((item) => item.word.box));
    return [
      hit.word === undefined
        ? { kind: hit.kind, box, sure: hit.sure }
        : { kind: hit.kind, box, sure: hit.sure, word: hit.word },
    ];
  });
  return dedupe(found);
}

/** For each name that was typed, how many places carry one of its words. */
export function nameCounts(
  found: readonly Finding[],
  names: readonly string[],
): { readonly name: string; readonly count: number }[] {
  return names
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .map((name) => {
      const words = name
        .split(/\s+/)
        .map(plainWord)
        .filter((word) => word.length >= 2);
      const count = found.filter(
        (finding) =>
          finding.kind === 'name' && finding.word !== undefined && words.includes(finding.word),
      ).length;
      return { name, count };
    });
}

const rank = new Map<Kind, number>(kinds.map((kind, at) => [kind, at]));

/** One find per place. Two that overlap become one box around both, so that the smaller one never leaves part of the larger one open. */
export function dedupe(found: readonly Finding[]): Finding[] {
  const order = [...found].sort(
    (one, other) =>
      Number(other.sure) - Number(one.sure) ||
      (rank.get(one.kind) ?? 0) - (rank.get(other.kind) ?? 0),
  );
  const kept: Finding[] = [];
  for (const finding of order) {
    const at = kept.findIndex(
      (other) =>
        overlap(other.box, finding.box) > 0.5 * Math.min(area(other.box), area(finding.box)),
    );
    const other = kept[at];
    if (other === undefined) {
      kept.push(finding);
    } else if (other.sure === finding.sure) {
      const larger = area(finding.box) > area(other.box) ? finding : other;
      kept[at] = { ...larger, box: join([other.box, finding.box]) };
    } else if (overlap(other.box, finding.box) < 0.9 * area(finding.box)) {
      kept.push(finding);
    }
  }
  return kept.sort((one, other) => one.box.y - other.box.y || one.box.x - other.box.x);
}
