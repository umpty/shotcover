import { area, type Box, overlap } from './geometry.ts';

export type Word = { readonly text: string; readonly box: Box; readonly confidence: number };
export type Line = { readonly words: readonly Word[] };

type Band = {
  readonly top: number;
  readonly bottom: number;
  readonly from: number;
  readonly to: number;
};
export type Plan = { readonly scale: number; readonly bands: readonly Band[] };

const widest = 6000;
const tallest = 2000;
const reach = 80;

/** How much to enlarge, and which strips to read. A strip owns the lines whose middle lies in it; the overlap is for lines on a seam. */
export function plan(width: number, height: number): Plan {
  const wanted = width <= 1000 ? 3 : width <= 1900 ? 2 : width <= 2600 ? 1.5 : 1;
  const scale = Math.min(wanted, widest / width);
  const strip = Math.max(200, Math.floor(tallest / scale));
  const bands: Band[] = [];
  for (let from = 0; from < height; from += strip) {
    const to = Math.min(height, from + strip);
    bands.push({ from, to, top: Math.max(0, from - reach), bottom: Math.min(height, to + reach) });
  }
  return { scale, bands };
}

export type Ink = 'dark' | 'light' | 'both';

/** Light text on a dark ground is read on the inverted picture. A mixed strip is read both ways. */
export function ink(luma: Uint8Array): Ink {
  let dark = 0;
  for (const value of luma) {
    dark += value < 110 ? 1 : 0;
  }
  const share = dark / Math.max(1, luma.length);
  return share >= 0.6 ? 'light' : share >= 0.12 ? 'both' : 'dark';
}

export function lumas(image: ImageData, top: number, bottom: number): Uint8Array {
  const { width, data } = image;
  const out = new Uint8Array(Math.ceil(((bottom - top) * width) / 7));
  let count = 0;
  for (let at = top * width; at < bottom * width && count < out.length; at += 7) {
    const from = at * 4;
    out[count++] = ((data[from] ?? 0) * 3 + (data[from + 1] ?? 0) * 6 + (data[from + 2] ?? 0)) / 10;
  }
  return out.subarray(0, count);
}

function same(one: Box, other: Box): boolean {
  return overlap(one, other) > 0.4 * Math.min(area(one), area(other));
}

/** Two readings of one place keep the more certain word. Lines that lose all their words go. */
export function merge(passes: readonly (readonly Line[])[]): Line[] {
  const kept = new Set<Word>();
  const placed: Word[] = [];
  const all = passes.flat().flatMap((line) => line.words);
  for (const word of [...all].sort((one, other) => other.confidence - one.confidence)) {
    if (!placed.some((other) => same(word.box, other.box))) {
      kept.add(word);
      placed.push(word);
    }
  }
  return passes
    .flat()
    .map((line) => ({ words: line.words.filter((word) => kept.has(word)) }))
    .filter((line) => line.words.length > 0);
}
