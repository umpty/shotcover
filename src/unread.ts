import { area, type Box, overlap } from './geometry.ts';
import type { Line } from './passes.ts';

const doubtful = 55;

/** The words that were read with little certainty. They are shown, never covered by themselves. */
export function unsure(lines: readonly Line[]): Box[] {
  return lines.flatMap((line) =>
    line.words.filter((word) => word.confidence < doubtful).map((word) => word.box),
  );
}

function luma(image: ImageData): Float32Array {
  const { width, height, data } = image;
  const out = new Float32Array(width * height);
  for (let at = 0; at < out.length; at++) {
    out[at] =
      ((data[at * 4] ?? 0) * 3 + (data[at * 4 + 1] ?? 0) * 6 + (data[at * 4 + 2] ?? 0)) / 10;
  }
  return out;
}

/** Strips of the picture that have the edges of text and that no reading covers. */
export function unread(image: ImageData, lines: readonly Line[]): Box[] {
  const { width, height } = image;
  const cell = Math.max(2, Math.round(width / 250));
  const columns = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const grey = luma(image);
  const edges = new Float32Array(columns * rows);
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const here = grey[y * width + x] ?? 0;
      const sideways = Math.abs(here - (grey[y * width + x + 1] ?? 0));
      const down = Math.abs(here - (grey[(y + 1) * width + x] ?? 0));
      if (sideways > 40 || down > 40) {
        const at = Math.floor(y / cell) * columns + Math.floor(x / cell);
        edges[at] = (edges[at] ?? 0) + 1;
      }
    }
  }
  const busy = new Uint8Array(columns * rows);
  for (let at = 0; at < busy.length; at++) {
    const share = (edges[at] ?? 0) / (cell * cell);
    busy[at] = share > 0.08 && share < 0.7 ? 1 : 0;
  }
  const seen = new Uint8Array(busy.length);
  const found: Box[] = [];
  const bridge = 4;
  for (let start = 0; start < busy.length; start++) {
    if (!busy[start] || seen[start]) {
      continue;
    }
    let left = columns;
    let right = 0;
    let top = rows;
    let bottom = 0;
    const queue = [start];
    seen[start] = 1;
    for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
      const x = next % columns;
      const y = Math.floor(next / columns);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -bridge; dx <= bridge; dx++) {
          const column = x + dx;
          const row = y + dy;
          const at = row * columns + column;
          if (column >= 0 && column < columns && row >= 0 && row < rows && busy[at] && !seen[at]) {
            seen[at] = 1;
            queue.push(at);
          }
        }
      }
    }
    const box: Box = {
      x: left * cell,
      y: top * cell,
      w: (right - left + 1) * cell,
      h: (bottom - top + 1) * cell,
    };
    if (right - left + 1 >= 4 && bottom - top + 1 >= 3 && bottom - top + 1 <= 8) {
      found.push(box);
    }
  }
  const words = lines.flatMap((line) => line.words.map((word) => word.box));
  return found.filter(
    (box) => words.reduce((sum, word) => sum + overlap(box, word), 0) < 0.3 * area(box),
  );
}
