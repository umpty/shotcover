import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import markup from '../../index.html?raw';
import { decode } from '../../src/decode.ts';
import { start } from '../../src/page.ts';
import type { Line } from '../../src/passes.ts';
import { colour } from '../../src/pixels.ts';
import { layout } from '../../src/png.ts';
import type { Reader } from '../../src/read.ts';

const waitFor = (check: () => unknown) => vi.waitFor(check, { timeout: 20_000 });

const width = 400;
const height = 200;
const mailBox = { x: 20, y: 20, w: 200, h: 20 };

function words(...parts: [string, number, number, number?][]): Line[] {
  return parts.map(([text, x, y, confidence]) => ({
    words: [{ text, confidence: confidence ?? 90, box: { x, y, w: text.length * 9, h: 18 } }],
  }));
}

async function picture(): Promise<File> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (context === null) {
    throw new Error('no canvas');
  }
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#000';
  context.font = '16px monospace';
  context.fillText('someone@voorbeeld.test', 20, 34);
  context.fillText('Author: Ilse Veenstra', 20, 94);
  context.fillText('just a line of words', 20, 154);
  return new File([await canvas.convertToBlob({ type: 'image/png' })], 'Shot of work.png', {
    type: 'image/png',
  });
}

const lines = (): Line[] => [
  ...words(['someone@voorbeeld.test', 20, 22]),
  {
    words: [
      { text: 'Author:', confidence: 90, box: { x: 20, y: 82, w: 63, h: 18 } },
      { text: 'Ilse', confidence: 90, box: { x: 90, y: 82, w: 40, h: 18 } },
    ],
  },
  ...words(['dubious', 20, 142, 20]),
];

function reader(read: Reader['read'] = async () => lines()): Reader {
  return { read, close: async () => undefined };
}

let stop = (): void => undefined;
const downloads: { blob: Promise<Blob>; download: string }[] = [];

function mount(services: Parameters<typeof start>[1]): void {
  document.body.replaceWith(new DOMParser().parseFromString(markup, 'text/html').body);
  stop = start(document, services);
}

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) {
    throw new Error(id);
  }
  return found;
}

function typed<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = element(id);
  if (!(found instanceof type)) {
    throw new Error(id);
  }
  return found;
}

const button = (id: string) => typed(id, HTMLButtonElement);
const chooser = () => typed('file', HTMLInputElement);
const area = (id: string) => typed(id, HTMLTextAreaElement);

async function open(file: File): Promise<void> {
  const input = chooser();
  const data = new DataTransfer();
  data.items.add(file);
  input.files = data.files;
  input.dispatchEvent(new Event('change'));
  await waitFor(() => expect(element('status').textContent).toBe('Read'));
}

const marks = (): HTMLElement[] => [...element('marks').querySelectorAll<HTMLElement>('[data-id]')];

beforeEach(() => {
  downloads.length = 0;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({
      blob: fetch(this.href).then((response) => response.blob()),
      download: this.download,
    });
  });
});

afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

test('a picture is read and what was found is covered, with a summary and a list', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  expect(element('covered').textContent).toBe('1 mail address, 1 name');
  expect(element('looks').textContent).toContain('1 word read with doubt');
  expect(marks().filter((mark) => mark.getAttribute('aria-pressed') === 'true')).toHaveLength(2);
  expect(marks().some((mark) => mark.dataset['sort'] === 'unsure')).toBe(true);
  expect(document.querySelectorAll('#list > li')).toHaveLength(marks().length);
  expect(element('list').textContent).not.toContain('someone');
  expect(element('marks').textContent).not.toContain('someone');
});

test('a mark is switched with the keyboard and undone', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const first = marks()[0];
  first?.focus();
  await userEvent.keyboard(' ');
  expect(element('covered').textContent).toBe('1 name');
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(element('covered').textContent).toBe('1 mail address, 1 name');
  await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
  expect(element('covered').textContent).toBe('1 name');
  button('undo').click();
  expect(element('covered').textContent).toBe('1 mail address, 1 name');
});

test('a box by hand is added, moved, resized and removed with the keyboard alone', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  await userEvent.keyboard('n');
  const added = document.activeElement;
  expect(added instanceof HTMLElement && added.dataset['sort']).toBe('hand');
  const before = added instanceof HTMLElement ? added.style.left : '';
  await userEvent.keyboard('{ArrowRight}{ArrowRight}');
  expect(
    document.activeElement instanceof HTMLElement && document.activeElement.style.left,
  ).not.toBe(before);
  const wide =
    document.activeElement instanceof HTMLElement ? document.activeElement.style.width : '';
  await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
  expect(
    document.activeElement instanceof HTMLElement && document.activeElement.style.width,
  ).not.toBe(wide);
  await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
  expect(element('covered').textContent).toContain('1 box by hand');
  await userEvent.keyboard('{Delete}');
  expect(element('covered').textContent).toBe('1 mail address, 1 name');
});

test('a box is drawn with the pointer', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const area = element('marks');
  const rect = area.getBoundingClientRect();
  const at = (x: number, y: number) => ({
    clientX: rect.left + x,
    clientY: rect.top + y,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    bubbles: true,
  });
  area.dispatchEvent(new PointerEvent('pointerdown', at(2, 2)));
  area.dispatchEvent(new PointerEvent('pointermove', at(60, 40)));
  expect(area.querySelector('[data-draft]')).not.toBeNull();
  area.dispatchEvent(new PointerEvent('pointerup', at(60, 40)));
  expect(element('covered').textContent).toContain('1 box by hand');
  area.dispatchEvent(new PointerEvent('pointerdown', at(2, 2)));
  area.dispatchEvent(new PointerEvent('pointercancel', at(2, 2)));
  area.dispatchEvent(new PointerEvent('pointerup', at(3, 3)));
  expect(element('covered').textContent).toContain('1 box by hand');
});

test('the saved file has only pixels, the covered places are one colour, and it was read again', async () => {
  mount({
    open: async () =>
      reader(async (image) =>
        (image.data[((mailBox.y + 8) * width + mailBox.x + 30) * 4] ?? 0) === colour[0]
          ? []
          : lines(),
      ),
  });
  await open(await picture());
  button('save').click();
  await waitFor(() =>
    expect(element('reread').textContent).toBe('Nothing of the kinds above is left'),
  );
  expect(downloads).toHaveLength(1);
  expect(downloads[0]?.download).toBe('Shot-of-work-covered.png');
  const blob = await (downloads[0]?.blob ?? Promise.reject(new Error('no download')));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts = layout(bytes);
  expect(parts.types.filter((type) => type !== 'IDAT')).toEqual(['IHDR', 'IEND']);
  expect(parts.trailing).toBe(0);
  const { image } = await decode(blob, 'x');
  const at = ((mailBox.y + 8) * width + mailBox.x + 30) * 4;
  expect([...image.data.subarray(at, at + 4)]).toEqual([...colour]);
  const before = await decode(await picture(), 'x');
  expect(before.image.data.some((value, index) => value !== image.data[index])).toBe(true);
  expect(element('status').textContent).toContain('Saved');
});

test('after saving, text that the reader still finds is named by place', async () => {
  mount({ open: async () => reader(async () => lines()) });
  await open(await picture());
  button('save').click();
  await waitFor(() => expect(element('reread').textContent).toContain('still readable'));
  expect(element('reread').dataset['state']).toBe('bad');
});

test('the list can switch a place, remove a box by hand and cover a name everywhere', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const row = () => document.querySelector<HTMLElement>('#list [data-role="toggle"]');
  row()?.click();
  expect(element('covered').textContent).toBe('1 name');
  expect(row()?.getAttribute('aria-pressed')).toBe('false');
  document.querySelector<HTMLElement>('#list [data-role="everywhere"]')?.click();
  expect(area('names').value).toBe('ilse');
  await userEvent.keyboard('n');
  document.querySelector<HTMLElement>('#list [data-role="remove"]')?.click();
  expect(element('covered').textContent).toBe('1 name');
});

test('names typed in the field are covered and need no reading again', async () => {
  const read = vi.fn(async () => lines());
  mount({ open: async () => reader(read) });
  await open(await picture());
  const field = area('names');
  field.value = 'dubious\n\n';
  field.dispatchEvent(new Event('input'));
  expect(read).toHaveBeenCalledTimes(1);
  expect(element('covered').textContent).toBe('1 mail address, 2 names');
});

test('a file that is not a picture says so, and the page stays usable', async () => {
  mount({ open: async () => reader() });
  const input = chooser();
  const data = new DataTransfer();
  data.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' }));
  input.files = data.files;
  input.dispatchEvent(new Event('change'));
  await waitFor(() => expect(element('problem').textContent).toContain('not a picture'));
  expect(element('work').hidden).toBe(true);
  await open(await picture());
  expect(element('problem').textContent).toBe('');
});

test('a reader that cannot start leaves the boxes by hand working', async () => {
  mount({
    open: async () => {
      throw new Error('no engine');
    },
  });
  const input = chooser();
  const data = new DataTransfer();
  data.items.add(await picture());
  input.files = data.files;
  input.dispatchEvent(new Event('change'));
  await waitFor(() => expect(element('problem').textContent).toContain('could not start'));
  expect(element('work').hidden).toBe(false);
  await userEvent.keyboard('n');
  expect(element('covered').textContent).toContain('1 box by hand');
  button('save').click();
  await waitFor(() => expect(element('reread').textContent).toContain('not read again'));
  expect(downloads).toHaveLength(1);
});

test('reading can be stopped, and the page says so', async () => {
  mount({
    open: async () =>
      reader(
        (_image, _progress, signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
          }),
      ),
  });
  const input = chooser();
  const data = new DataTransfer();
  data.items.add(await picture());
  input.files = data.files;
  input.dispatchEvent(new Event('change'));
  await waitFor(() => expect(element('reading').hidden).toBe(false));
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(element('status').textContent).toContain('Stopped'));
  expect(element('reading').hidden).toBe(true);
});

test('a picture can be pasted and dropped, and a new picture starts over', async () => {
  mount({ open: async () => reader() });
  const pasted = new DataTransfer();
  pasted.items.add(await picture());
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: pasted, bubbles: true }));
  await waitFor(() => expect(element('status').textContent).toBe('Read'));
  button('again').click();
  expect(element('start').hidden).toBe(false);
  const dropped = new DataTransfer();
  dropped.items.add(await picture());
  document.dispatchEvent(
    new DragEvent('dragover', { dataTransfer: dropped, bubbles: true, cancelable: true }),
  );
  document.dispatchEvent(
    new DragEvent('drop', { dataTransfer: dropped, bubbles: true, cancelable: true }),
  );
  await waitFor(() => expect(element('status').textContent).toBe('Read'));
});

test('full size is switched, and save goes with the shortcut', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  button('zoom').click();
  expect(element('frame').hasAttribute('data-full')).toBe(true);
  button('draw').click();
  expect(element('marks').hasAttribute('data-draw')).toBe(true);
  await userEvent.keyboard('{Control>}s{/Control}');
  await waitFor(() => expect(downloads).toHaveLength(1));
});

test('copying puts one PNG on the clipboard where the browser allows it', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const written: ClipboardItem[][] = [];
  const write = vi.spyOn(navigator.clipboard, 'write').mockImplementation(async (items) => {
    written.push([...items]);
    const [item] = items;
    const blob = await item?.getType('image/png');
    expect(blob?.type).toBe('image/png');
  });
  button('copy').click();
  await waitFor(() => expect(element('status').textContent).toBe('Copied'));
  expect(write).toHaveBeenCalledOnce();
  expect(written[0]).toHaveLength(1);
});

test('saving leaves the picture in the page as it was, so a box switched off shows the original again', async () => {
  mount({ open: async () => reader(async () => lines()) });
  await open(await picture());
  button('save').click();
  await waitFor(() => expect(downloads).toHaveLength(1));
  const first = await decode(await (downloads[0]?.blob ?? Promise.reject(new Error('none'))), 'x');
  const at = ((mailBox.y + 8) * width + mailBox.x + 30) * 4;
  expect([...first.image.data.subarray(at, at + 3)]).toEqual([colour[0], colour[1], colour[2]]);
  await waitFor(() => expect(button('save').disabled).toBe(false));
  const row = document.querySelector<HTMLElement>('#list [data-role="toggle"]');
  row?.click();
  button('save').click();
  await waitFor(() => expect(downloads).toHaveLength(2));
  const second = await decode(await (downloads[1]?.blob ?? Promise.reject(new Error('none'))), 'x');
  const original = await decode(await picture(), 'x');
  expect([...second.image.data.subarray(at, at + 3)]).toEqual([
    ...original.image.data.subarray(at, at + 3),
  ]);
  expect([...second.image.data.subarray(at, at + 3)]).not.toEqual([
    colour[0],
    colour[1],
    colour[2],
  ]);
});

test('saving and copying wait until the reading is done or stopped', async () => {
  mount({
    open: async () =>
      reader(
        (_image, _progress, signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
          }),
      ),
  });
  const data = new DataTransfer();
  data.items.add(await picture());
  chooser().files = data.files;
  chooser().dispatchEvent(new Event('change'));
  await waitFor(() => expect(element('reading').hidden).toBe(false));
  expect(button('save').disabled).toBe(true);
  expect(button('copy').disabled).toBe(true);
  button('stop').click();
  await waitFor(() => expect(button('save').disabled).toBe(false));
  expect(button('copy').disabled).toBe(false);
});
