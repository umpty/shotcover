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

/** Connected stretches of busy cells, joined over gaps of `gapX` and `gapY` cells, that have the shape of a line of text. */
function strips(
  busy: Uint8Array,
  columns: number,
  rows: number,
  gapX: number,
  gapY: number,
  cell: number,
  tall: boolean,
): Box[] {
  const seen = new Uint8Array(busy.length);
  const found: Box[] = [];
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
      for (let dy = -gapY; dy <= gapY; dy++) {
        for (let dx = -gapX; dx <= gapX; dx++) {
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
    const across = right - left + 1;
    const down = bottom - top + 1;
    const thin = Math.min(across, down);
    const shaped = tall ? down >= 12 && down >= across * 2 : across >= 4 && across >= down;
    if (shaped && thin >= 3 && thin <= 8) {
      found.push({
        x: left * cell,
        y: top * cell,
        w: across * cell,
        h: down * cell,
      });
    }
  }
  return found;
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
  const found = [
    ...strips(busy, columns, rows, 4, 1, cell, false),
    ...strips(busy, columns, rows, 1, 4, cell, true),
  ];
  const words = lines.flatMap((line) => line.words.map((word) => word.box));
  return found.filter(
    (box) => words.reduce((sum, word) => sum + overlap(box, word), 0) < 0.3 * area(box),
  );
}
