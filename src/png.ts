const signature = [137, 80, 78, 71, 13, 10, 26, 10] as const;

const table = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value = (table[(value ^ byte) & 0xff] ?? 0) ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

const keep = ['IHDR', 'IDAT', 'IEND'];

/** The same picture with only the chunks that a picture needs, each copied with its own checksum. Anything after the end is dropped. */
export function bare(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const parts = layout(bytes);
  if (!parts.sound) {
    throw new Error('the picture was not written as a PNG');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: Uint8Array[] = [new Uint8Array(signature)];
  for (let at = 8; at + 12 <= bytes.length; ) {
    const end = at + 12 + view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (keep.includes(type)) {
      kept.push(bytes.subarray(at, end));
    }
    if (type === 'IEND') {
      break;
    }
    at = end;
  }
  const out = new Uint8Array(kept.reduce((sum, part) => sum + part.length, 0));
  let place = 0;
  for (const part of kept) {
    out.set(part, place);
    place += part.length;
  }
  return out;
}

/** A new file from the pixels, written by the browser and cut down to header, data and end: no colour profile, no text, no thumbnail. */
export async function encodePng(image: ImageData): Promise<Blob> {
  const { width, height } = image;
  if (width < 1 || height < 1) {
    throw new RangeError('the picture has no pixels');
  }
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new RangeError('this browser cannot make a canvas of that size');
  }
  context.putImageData(image, 0, 0);
  const written = new Uint8Array(
    await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer(),
  );
  return new Blob([bare(written)], { type: 'image/png' });
}

export type Layout = {
  readonly types: readonly string[];
  readonly trailing: number;
  readonly sound: boolean;
};

/** Walks the structure of a file: the length of every chunk, its checksum, and what follows the last one. */
export function layout(bytes: Uint8Array): Layout {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const types: string[] = [];
  let sound = bytes.length >= 8 && signature.every((value, at) => bytes[at] === value);
  let at = sound ? 8 : bytes.length;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const end = at + 12 + length;
    if (end > bytes.length) {
      sound = false;
      break;
    }
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    types.push(type);
    sound &&= crc32(bytes.subarray(at + 4, end - 4)) === view.getUint32(end - 4);
    at = end;
    if (type === 'IEND') {
      break;
    }
  }
  sound &&= types.at(-1) === 'IEND';
  return { types, trailing: bytes.length - at, sound };
}
