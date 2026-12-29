const largest = 40_000_000;
const safe = 16_777_216;

export type Picture = { readonly image: ImageData; readonly name: string };

/** A reason that a person can act on. */
export class Refusal extends Error {}

function surface(width: number, height: number): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (context === null) {
    throw new Refusal('This browser cannot make a canvas of that size');
  }
  return context;
}

function megapixels(pixels: number): string {
  return String(Math.round(pixels / 1e5) / 10);
}

/** The size that a file says it has, read from its header without decoding: PNG, GIF, BMP, JPEG and WebP. */
export function peek(bytes: Uint8Array): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number, length: number) =>
    String.fromCharCode(...bytes.subarray(at, at + length));
  if (bytes.length >= 24 && text(1, 3) === 'PNG') {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length >= 10 && text(0, 4) === 'GIF8') {
    return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  if (bytes.length >= 26 && text(0, 2) === 'BM') {
    return { width: Math.abs(view.getInt32(18, true)), height: Math.abs(view.getInt32(22, true)) };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 9 < bytes.length; ) {
      if (bytes[at] !== 0xff) {
        return undefined;
      }
      const marker = bytes[at + 1] ?? 0;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
      }
      at += marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) ? 2 : 2 + view.getUint16(at + 2);
    }
    return undefined;
  }
  if (bytes.length >= 30 && text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') {
    const kind = text(12, 4);
    if (kind === 'VP8X') {
      return {
        width: 1 + (view.getUint16(24, true) | ((bytes[26] ?? 0) << 16)),
        height: 1 + (view.getUint16(27, true) | ((bytes[29] ?? 0) << 16)),
      };
    }
    if (kind === 'VP8L') {
      const bits = view.getUint32(21, true);
      return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
    }
    if (kind === 'VP8 ') {
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    }
  }
  return undefined;
}

/** True when this browser can make and read back a canvas of that many pixels. */
function canvasFits(pixels: number): boolean {
  try {
    const width = 4096;
    const height = Math.ceil(pixels / width);
    const context = new OffscreenCanvas(width, height).getContext('2d', {
      willReadFrequently: true,
    });
    if (context === null) {
      return false;
    }
    context.fillRect(0, height - 1, 1, 1);
    return (context.getImageData(0, height - 1, 1, 1).data[3] ?? 0) === 255;
  } catch {
    return false;
  }
}

/** The largest picture, in pixels, that this browser works with: the limit of the page, or what its canvas allows. */
function workingLimit(wanted: number, most: number): number {
  if (wanted > most || wanted <= safe) {
    return most;
  }
  const options = [most, safe, 8e6, 4e6].filter((pixels) => pixels <= most);
  return options.find(canvasFits) ?? 4e6;
}

function refuse(pixels: number, limit: number): Refusal {
  return new Refusal(
    `The picture has ${megapixels(pixels)} megapixels, the most that works here is ${megapixels(limit)}`,
  );
}

async function bitmap(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, {
      imageOrientation: 'from-image',
      colorSpaceConversion: 'default',
    });
  } catch (cause) {
    if (
      cause instanceof TypeError ||
      (cause instanceof DOMException && cause.name === 'InvalidStateError')
    ) {
      throw new Refusal('This is not a picture the browser can read', { cause });
    }
    return createImageBitmap(file);
  }
}

/** The pixels as they are shown: turned by the orientation of the file, in sRGB. A picture that is too large is refused before it is decoded, when its header says how large it is. */
export async function decode(file: Blob, name: string, most = largest): Promise<Picture> {
  if (file.size === 0) {
    throw new Refusal('The file is empty');
  }
  const header = peek(new Uint8Array(await file.slice(0, 65_536).arrayBuffer()));
  if (header !== undefined) {
    const limit = workingLimit(header.width * header.height, most);
    if (header.width * header.height > limit) {
      throw refuse(header.width * header.height, limit);
    }
  }
  const source = await bitmap(file);
  try {
    const { width, height } = source;
    const limit = workingLimit(width * height, most);
    if (width * height > limit) {
      throw refuse(width * height, limit);
    }
    const context = surface(width, height);
    context.drawImage(source, 0, 0);
    return { image: context.getImageData(0, 0, width, height), name };
  } catch (cause) {
    if (cause instanceof Refusal) {
      throw cause;
    }
    throw new Refusal('This picture is too large for this browser', { cause });
  } finally {
    source.close();
  }
}
