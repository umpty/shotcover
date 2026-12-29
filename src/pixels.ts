import type { Box } from './geometry.ts';

export const colour = [17, 17, 17, 255] as const;

function bounds(box: Box, width: number, height: number) {
  return {
    left: Math.max(0, Math.floor(box.x)),
    top: Math.max(0, Math.floor(box.y)),
    right: Math.min(width, Math.ceil(box.x + box.w)),
    bottom: Math.min(height, Math.ceil(box.y + box.h)),
  };
}

/** Writes one flat colour into the pixels of each box. Nothing is drawn over: what was there is overwritten. */
export function cover(image: ImageData, boxes: readonly Box[]): void {
  const { width, height, data } = image;
  for (const box of boxes) {
    const { left, top, right, bottom } = bounds(box, width, height);
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        data.set(colour, (y * width + x) * 4);
      }
    }
  }
}

/** True when the pixels of the box have exactly one value. */
export function isFlat(image: ImageData, box: Box): boolean {
  const { width, height, data } = image;
  const { left, top, right, bottom } = bounds(box, width, height);
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const at = (y * width + x) * 4;
      if (colour.some((value, channel) => data[at + channel] !== value)) {
        return false;
      }
    }
  }
  return true;
}

/** A pixel that cannot be seen holds no colour in the file either. */
export function clearInvisible(image: ImageData): void {
  const { data } = image;
  for (let at = 3; at < data.length; at += 4) {
    if (data[at] === 0) {
      data.fill(0, at - 3, at);
    }
  }
}

export type Patch = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
};

/** What lies under the boxes, kept so that it can be put back after the covered copy was written. */
export function lift(image: ImageData, boxes: readonly Box[]): Patch[] {
  const { width, height, data } = image;
  return boxes.map((box) => {
    const { left, top, right, bottom } = bounds(box, width, height);
    const w = Math.max(0, right - left);
    const h = Math.max(0, bottom - top);
    const part = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      part.set(
        data.subarray(((top + y) * width + left) * 4, ((top + y) * width + left + w) * 4),
        y * w * 4,
      );
    }
    return { left, top, width: w, height: h, data: part };
  });
}

export function put(image: ImageData, patches: readonly Patch[]): void {
  for (const patch of [...patches].reverse()) {
    for (let y = 0; y < patch.height; y++) {
      image.data.set(
        patch.data.subarray(y * patch.width * 4, (y + 1) * patch.width * 4),
        ((patch.top + y) * image.width + patch.left) * 4,
      );
    }
  }
}
