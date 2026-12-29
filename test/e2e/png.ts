import { inflateSync } from 'node:zlib';
import { crc32, layout } from '../../src/png.ts';

export type Decoded = {
  readonly width: number;
  readonly height: number;
  readonly types: readonly string[];
  readonly trailing: number;
  readonly sound: boolean;
  pixel(x: number, y: number): readonly number[];
};

/** Reads a PNG written by the page. Only the filters that the page writes and the usual ones for 8 bit pictures. */
export function readPng(bytes: Uint8Array): Decoded {
  const parts = layout(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const channels = bytes[25] === 6 ? 4 : 3;
  const data: Uint8Array[] = [];
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at);
    if (String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === 'IDAT') {
      data.push(bytes.subarray(at + 8, at + 8 + length));
    }
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    for (let x = 0; x < stride; x++) {
      const value = raw[y * (stride + 1) + 1 + x] ?? 0;
      const left = x >= channels ? (out[y * stride + x - channels] ?? 0) : 0;
      const up = y > 0 ? (out[(y - 1) * stride + x] ?? 0) : 0;
      const corner = x >= channels && y > 0 ? (out[(y - 1) * stride + x - channels] ?? 0) : 0;
      const guess = left + up - corner;
      const nearest = Math.min(
        Math.abs(guess - left),
        Math.abs(guess - up),
        Math.abs(guess - corner),
      );
      const nearer =
        Math.abs(guess - left) === nearest ? left : Math.abs(guess - up) === nearest ? up : corner;
      const predictor = [0, left, up, (left + up) >> 1, nearer][filter] ?? 0;
      out[y * stride + x] = (value + predictor) & 255;
    }
  }
  return {
    width,
    height,
    ...parts,
    pixel: (x, y) => [...out.subarray(y * stride + x * channels, y * stride + (x + 1) * channels)],
  };
}

/** A picture of one flat colour, as a file, made without a canvas so that a browser cannot refuse to make it. */
export async function flatPng(width: number, height: number): Promise<Buffer> {
  const { createDeflate } = await import('node:zlib');
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const chunk = (type: string, body: Buffer): Buffer => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const deflate = createDeflate();
  const parts: Buffer[] = [];
  deflate.on('data', (part: Buffer) => parts.push(part));
  const done = new Promise<void>((resolve) => deflate.on('end', resolve));
  const row = Buffer.alloc(1 + width * 3, 200);
  row[0] = 0;
  for (let y = 0; y < height; y++) {
    if (!deflate.write(row)) {
      await new Promise((resolve) => deflate.once('drain', resolve));
    }
  }
  deflate.end();
  await done;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', Buffer.concat(parts)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
