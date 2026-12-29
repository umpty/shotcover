import { decode } from './decode.ts';
import type { Box } from './geometry.ts';
import { type Finding, find } from './kinds.ts';
import type { Line } from './passes.ts';
import { isFlat } from './pixels.ts';
import { layout } from './png.ts';

export type Report = {
  /** Only the three chunks that every picture needs, and nothing after the last. */
  readonly bare: boolean;
  readonly flat: boolean;
  readonly left: readonly Finding[];
  readonly read: boolean;
};

const only = ['IHDR', 'IDAT', 'IEND'];

/** The file that was written, read back: its structure, the pixels under every box, and what the reader still finds. */
export async function verify(
  file: Blob,
  covered: readonly Box[],
  read: ((image: ImageData) => Promise<Line[]>) | undefined,
  names: readonly string[],
): Promise<Report> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parts = layout(bytes);
  const bare =
    parts.sound &&
    parts.trailing === 0 &&
    parts.types.every((type) => only.includes(type)) &&
    parts.types[0] === 'IHDR';
  const { image } = await decode(file, 'result');
  const flat = covered.every((box) => isFlat(image, box));
  if (read === undefined) {
    return { bare, flat, left: [], read: false };
  }
  const lines = await read(image);
  return { bare, flat, left: find(lines, { names }).filter((finding) => finding.sure), read: true };
}
