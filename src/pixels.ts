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
