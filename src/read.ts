import { type Block, createWorker, type InitOptions, PSM } from 'tesseract.js';
import type { Box } from './geometry.ts';
import { ink, type Line, lumas, merge, plan, type Word } from './passes.ts';
import { only, policy } from './trusted.ts';

/** The engine writes notes about what it saw, such as accents, to its debug file. They go nowhere. */
const quiet: Partial<InitOptions> & Record<string, string> = { debug_file: '/dev/null' };

export type Reader = {
  read(image: ImageData, progress: (share: number) => void, stop: AbortSignal): Promise<Line[]>;
  close(): Promise<void>;
};

const simdProbe = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11,
]);

function engineAddress(name: string): string {
  return new URL(`./engine/${name}`, document.baseURI).href;
}

async function strip(
  image: ImageData,
  top: number,
  bottom: number,
  scale: number,
  invert: boolean,
): Promise<Blob> {
  const { width } = image;
  const height = bottom - top;
  const rows = new ImageData(
    new Uint8ClampedArray(image.data.buffer, top * width * 4, width * height * 4),
    width,
    height,
  );
  if (invert) {
    const copy = new ImageData(new Uint8ClampedArray(rows.data), width, height);
    for (let at = 0; at < copy.data.length; at += 4) {
      copy.data[at] = 255 - (copy.data[at] ?? 0);
      copy.data[at + 1] = 255 - (copy.data[at + 1] ?? 0);
      copy.data[at + 2] = 255 - (copy.data[at + 2] ?? 0);
    }
    return strip(copy, 0, height, scale, false);
  }
  const small = new OffscreenCanvas(width, height);
  small.getContext('2d')?.putImageData(rows, 0, 0);
  const big = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
  const context = big.getContext('2d');
  if (context === null) {
    throw new Error('no canvas');
  }
  context.imageSmoothingQuality = 'high';
  context.drawImage(small, 0, 0, big.width, big.height);
  return big.convertToBlob({ type: 'image/png' });
}

function toLines(blocks: Block[] | null, scale: number, left: number, top: number): Line[] {
  const lines: Line[] = [];
  for (const block of blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const words: Word[] = [];
        for (const word of line.words) {
          const { x0, y0, x1, y1 } = word.bbox;
          const box: Box = {
            x: left + x0 / scale,
            y: top + y0 / scale,
            w: (x1 - x0) / scale,
            h: (y1 - y0) / scale,
          };
          words.push({ text: String(word.text).trim(), box, confidence: Number(word.confidence) });
        }
        lines.push({ words: words.filter((word) => word.text !== '') });
      }
    }
  }
  return lines;
}

export async function openReader(): Promise<Reader> {
  const address = engineAddress('worker.js');
  const rules = policy(window.trustedTypes, only(address));
  const Native = globalThis.Worker;
  globalThis.Worker = class extends Native {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(rules.createScriptURL(String(url)), options);
    }
  };
  const simd = WebAssembly.validate(simdProbe);
  try {
    const engine = await createWorker(
      'eng',
      1,
      {
        workerPath: address,
        workerBlobURL: false,
        corePath: engineAddress(
          simd ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js',
        ),
        langPath: engineAddress('').replace(/\/$/, ''),
        cacheMethod: 'none',
        gzip: true,
      },
      quiet,
    );
    await engine.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    });
    return {
      async read(image, progress, stop) {
        const { scale, bands } = plan(image.width, image.height);
        const found: Line[] = [];
        for (const [index, band] of bands.entries()) {
          const mode = ink(lumas(image, band.top, band.bottom));
          const passes: Line[][] = [];
          for (const invert of mode === 'both' ? [false, true] : [mode === 'light']) {
            stop.throwIfAborted();
            const bytes = await strip(image, band.top, band.bottom, scale, invert);
            const { data } = await engine.recognize(bytes, {}, { blocks: true });
            passes.push(toLines(data.blocks, scale, 0, band.top));
          }
          const own = merge(passes).filter((line) => {
            const middle =
              line.words.reduce((sum, word) => sum + word.box.y + word.box.h / 2, 0) /
              line.words.length;
            return middle >= band.from && middle < band.to;
          });
          found.push(...own);
          progress((index + 1) / bands.length);
        }
        return found;
      },
      close: async () => {
        await engine.terminate();
      },
    };
  } finally {
    globalThis.Worker = Native;
  }
}
