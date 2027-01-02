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
  await waitFor(() => expect(element('status').textContent).toBe('Reading done'));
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

/** Click Save and then the second click, and return what was downloaded. */
async function saveFile(): Promise<{ blob: Blob; download: string }> {
  const before = downloads.length;
  button('save').click();
  await waitFor(() => expect(typed('review', HTMLDialogElement).open).toBe(true));
  button('confirm').click();
  await waitFor(() => expect(downloads).toHaveLength(before + 1));
  const last = downloads.at(-1);
  if (last === undefined) {
    throw new Error('no download');
  }
  return { blob: await last.blob, download: last.download };
}

function fire(target: Element, type: string, init: PointerEventInit): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, ...init }));
}

const covers = () => element('covered').textContent;

test('a picture is read and what was found is covered, with a summary and a list', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  expect(covers()).toBe('1 mail address, 1 name');
  expect(element('looks').textContent).toContain('1 word read with doubt');
  expect(marks().filter((mark) => mark.getAttribute('aria-pressed') === 'true')).toHaveLength(2);
  expect(marks().some((mark) => mark.dataset['sort'] === 'unsure')).toBe(true);
  expect(document.querySelectorAll('#list > li')).toHaveLength(marks().length);
  expect(element('list').textContent).not.toContain('someone');
  expect(element('marks').textContent).not.toContain('someone');
  const labels = [...document.querySelectorAll('#list [data-role="toggle"]')].map(
    (row) => row.textContent,
  );
  expect(new Set(labels).size).toBe(labels.length);
});

test('after reading, nothing can be undone: the finds are the starting point', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  expect(button('undo').disabled).toBe(true);
  expect(button('redo').disabled).toBe(true);
  marks()[0]?.click();
  expect(button('undo').disabled).toBe(false);
});

test('text that has edges and no reading is marked as text that was not read', async () => {
  mount({ open: async () => reader(async () => []) });
  await open(await picture());
  const unread = marks().filter((mark) => mark.dataset['sort'] === 'unread');
  expect(unread.length).toBeGreaterThan(0);
  expect(unread.every((mark) => mark.getAttribute('aria-pressed') === 'false')).toBe(true);
  expect(element('looks').textContent).toContain('places with text and no reading');
  expect(element('looks').dataset['state']).toBe('bad');
});

test('a mark is switched with the keyboard and undone', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  marks()[0]?.focus();
  await userEvent.keyboard(' ');
  expect(covers()).toBe('1 name');
  await userEvent.keyboard('{Control>}z{/Control}');
  expect(covers()).toBe('1 mail address, 1 name');
  await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
  expect(covers()).toBe('1 name');
  button('undo').click();
  expect(covers()).toBe('1 mail address, 1 name');
});

test('arrow keys move a box only after Enter, so that they can scroll the page otherwise', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const first = marks()[0];
  first?.focus();
  const left = first?.style.left;
  await userEvent.keyboard('{ArrowRight}{ArrowDown}');
  expect(marks()[0]?.style.left).toBe(left);
  await userEvent.keyboard('{Enter}');
  expect(marks()[0]?.hasAttribute('data-moving')).toBe(true);
  await userEvent.keyboard('{ArrowRight}');
  expect(marks()[0]?.style.left).not.toBe(left);
  await userEvent.keyboard('{Enter}{ArrowRight}');
  const after = marks()[0]?.style.left;
  await userEvent.keyboard('{ArrowRight}');
  expect(marks()[0]?.style.left).toBe(after);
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
  expect(covers()).toContain('1 box by hand');
  await userEvent.keyboard('{Delete}');
  expect(covers()).toBe('1 mail address, 1 name');
});

test('a box is drawn with the pointer on the empty picture', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const area2 = element('marks');
  const rect = area2.getBoundingClientRect();
  const at = (x: number, y: number) => ({
    clientX: rect.left + x,
    clientY: rect.top + y,
    pointerType: 'mouse',
  });
  fire(area2, 'pointerdown', at(300, 120));
  fire(area2, 'pointermove', at(360, 160));
  expect(area2.querySelector('[data-draft]')).not.toBeNull();
  fire(area2, 'pointerup', at(0.9, 0.9));
  expect(covers()).toContain('1 box by hand');
  fire(area2, 'pointerdown', at(0.7, 0.6));
  fire(area2, 'pointercancel', at(0.7, 0.6));
  fire(area2, 'pointerup', at(0.71, 0.61));
  expect(covers()).toContain('1 box by hand');
});

test('dragging a covered box moves it and does not uncover it, a click without moving switches it', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const mail = marks().find((mark) => mark.dataset['sort'] === 'mail');
  if (mail === undefined) {
    throw new Error('no mail mark');
  }
  const rect = mail.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const left = mail.style.left;
  fire(mail, 'pointerdown', { clientX: x, clientY: y, pointerType: 'mouse' });
  fire(mail, 'pointermove', { clientX: x + 30, clientY: y + 3, pointerType: 'mouse' });
  fire(mail, 'pointerup', { clientX: x + 30, clientY: y + 3, pointerType: 'mouse' });
  const after = marks().find((mark) => mark.dataset['sort'] === 'mail');
  after?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  expect(covers()).toBe('1 mail address, 1 name');
  await new Promise((resolve) => setTimeout(resolve));
  const moved = marks().find((mark) => mark.dataset['sort'] === 'mail');
  expect(moved?.style.left).not.toBe(left);
  expect(moved?.getAttribute('aria-pressed')).toBe('true');
  fire(moved ?? mail, 'pointerdown', { clientX: x, clientY: y, pointerType: 'mouse' });
  fire(moved ?? mail, 'pointerup', { clientX: x, clientY: y, pointerType: 'mouse' });
  moved?.click();
  expect(covers()).toBe('1 name');
});

test('the corner handle makes a box larger', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const mail = marks().find((mark) => mark.dataset['sort'] === 'mail');
  const handle = mail?.querySelector('[data-handle]');
  if (mail === undefined || handle === null || handle === undefined) {
    throw new Error('no handle');
  }
  const width2 = mail.style.width;
  const rect = handle.getBoundingClientRect();
  fire(handle, 'pointerdown', {
    clientX: rect.left + 2,
    clientY: rect.top + 2,
    pointerType: 'mouse',
  });
  fire(handle, 'pointermove', {
    clientX: rect.left + 42,
    clientY: rect.top + 12,
    pointerType: 'mouse',
  });
  fire(handle, 'pointerup', {
    clientX: rect.left + 42,
    clientY: rect.top + 12,
    pointerType: 'mouse',
  });
  const after = marks().find((mark) => mark.dataset['sort'] === 'mail');
  expect(Number.parseFloat(after?.style.width ?? '0')).toBeGreaterThan(Number.parseFloat(width2));
  expect(covers()).toBe('1 mail address, 1 name');
});

test('a tap on a covered box with a finger does not uncover it, the list does', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const mail = marks().find((mark) => mark.dataset['sort'] === 'mail');
  if (mail === undefined) {
    throw new Error('no mail mark');
  }
  fire(mail, 'pointerdown', { clientX: 5, clientY: 5, pointerType: 'touch' });
  fire(mail, 'pointerup', { clientX: 5, clientY: 5, pointerType: 'touch' });
  mail.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  expect(covers()).toBe('1 mail address, 1 name');
  expect(element('status').textContent).toContain('list');
});

test('with Draw on, a finger draws a box, and without it a finger only scrolls', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const surface = element('marks');
  const rect = surface.getBoundingClientRect();
  const at = (x: number, y: number) => ({
    clientX: rect.left + x * rect.width,
    clientY: rect.top + y * rect.height,
    pointerType: 'touch',
  });
  fire(surface, 'pointerdown', at(0.7, 0.6));
  fire(surface, 'pointermove', at(0.9, 0.9));
  fire(surface, 'pointerup', at(0.9, 0.9));
  expect(covers()).not.toContain('by hand');
  button('draw').click();
  expect(button('draw').getAttribute('aria-pressed')).toBe('true');
  fire(surface, 'pointerdown', at(0.7, 0.6));
  fire(surface, 'pointermove', at(0.9, 0.9));
  fire(surface, 'pointerup', at(0.9, 0.9));
  expect(covers()).toContain('1 box by hand');
});

test('saving shows the result as it will be written, and the file is written by a second click', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  button('save').click();
  const dialog = typed('review', HTMLDialogElement);
  await waitFor(() => expect(dialog.open).toBe(true));
  expect(downloads).toHaveLength(0);
  expect(element('verdict').textContent).toBe(
    '2 covered. Look through the picture yourself. Places are marked to look at.',
  );
  expect(typed('result', HTMLCanvasElement).width).toBe(width);
  button('back').click();
  expect(dialog.open).toBe(false);
  expect(downloads).toHaveLength(0);
});

test('the saved file has only pixels, the covered places are one colour, and the page says what it looked at', async () => {
  mount({ open: async () => reader((image) => reader2(image)) });
  await open(await picture());
  const { blob, download } = await saveFile();
  expect(download).toBe('screenshot-covered.png');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts = layout(bytes);
  expect(parts.types.filter((type) => type !== 'IDAT')).toEqual(['IHDR', 'IEND']);
  expect(parts.trailing).toBe(0);
  const { image } = await decode(blob, 'x');
  const at = ((mailBox.y + 8) * width + mailBox.x + 30) * 4;
  expect([...image.data.subarray(at, at + 4)]).toEqual([...colour]);
  const before = await decode(await picture(), 'x');
  expect(before.image.data.some((value, index) => value !== image.data[index])).toBe(true);
  await waitFor(() => expect(element('reread').textContent).toContain('The boxes are solid'));
  expect(element('reread').textContent?.toLowerCase()).not.toContain('nothing');
  expect(element('status').textContent).toBe('Saved screenshot-covered.png');
});

/** A reader that finds the lines on the original and nothing on a painted picture. */
async function reader2(image: ImageData): Promise<Line[]> {
  const at = ((mailBox.y + 8) * width + mailBox.x + 30) * 4;
  return (image.data[at] ?? 0) === colour[0] ? [] : lines();
}

test('what the reader still finds in the saved file is named by place', async () => {
  mount({ open: async () => reader(async () => lines()) });
  await open(await picture());
  await saveFile();
  await waitFor(() => expect(element('reread').textContent).toContain('still finds'));
  expect(element('reread').dataset['state']).toBe('bad');
});

test('nothing is saved when nothing is covered, and the file is never called covered then', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const pressed = '#list [data-role="toggle"][aria-pressed="true"]';
  for (
    let row = document.querySelector<HTMLElement>(pressed);
    row !== null;
    row = document.querySelector<HTMLElement>(pressed)
  ) {
    row.click();
  }
  expect(covers()).toBe('Nothing covered');
  button('save').click();
  expect(typed('review', HTMLDialogElement).open).toBe(false);
  expect(element('status').textContent).toContain('nothing to save');
  await userEvent.keyboard('{Control>}s{/Control}');
  expect(typed('review', HTMLDialogElement).open).toBe(false);
  expect(downloads).toHaveLength(0);
});

test('saving and copying wait until the reading is done or stopped, by the buttons and by the key', async () => {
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
  await userEvent.keyboard('n');
  await userEvent.keyboard('{Control>}s{/Control}');
  expect(typed('review', HTMLDialogElement).open).toBe(false);
  expect(downloads).toHaveLength(0);
  button('stop').click();
  await waitFor(() => expect(button('save').disabled).toBe(false));
  expect(button('copy').disabled).toBe(false);
  await userEvent.keyboard('{Control>}s{/Control}');
  await waitFor(() => expect(typed('review', HTMLDialogElement).open).toBe(true));
});

test('a second picture ends the save of the first: nothing of the first can be written into it', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  button('save').click();
  const dialog = typed('review', HTMLDialogElement);
  await waitFor(() => expect(dialog.open).toBe(true));
  const white = new OffscreenCanvas(width, height);
  const context = white.getContext('2d');
  if (context !== null) {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
  }
  const second = new File([await white.convertToBlob({ type: 'image/png' })], 'white.png', {
    type: 'image/png',
  });
  const data = new DataTransfer();
  data.items.add(second);
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  await waitFor(() => expect(dialog.open).toBe(false));
  button('confirm').click();
  expect(downloads).toHaveLength(0);
  await waitFor(() => expect(element('status').textContent).toBe('Reading done'));
  await userEvent.keyboard('n');
  const copy = await saveFile();
  const { image } = await decode(copy.blob, 'x');
  let leaked = 0;
  let painted = 0;
  for (let at = 0; at < image.data.length; at += 4) {
    const grey = image.data[at] ?? 0;
    if (grey === colour[0]) {
      painted++;
    } else if (grey !== 255) {
      leaked++;
    }
  }
  expect(leaked).toBe(0);
  expect(painted).toBeGreaterThan(0);
});

test('a change while the result is shown ends the save: the file is not written', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  button('save').click();
  const dialog = typed('review', HTMLDialogElement);
  await waitFor(() => expect(dialog.open).toBe(true));
  button('undo').click();
  marks()[0]?.click();
  expect(dialog.open).toBe(false);
  button('confirm').click();
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(downloads).toHaveLength(0);
});

test('a change after saving takes the answer about the file away, and an old answer is not shown', async () => {
  let release: (() => void) | undefined;
  let calls = 0;
  mount({
    open: async () =>
      reader((image) => {
        calls++;
        if (calls === 1) {
          return Promise.resolve(lines());
        }
        return new Promise((resolve) => {
          release = () => resolve(reader2(image).then((found) => found));
        });
      }),
  });
  await open(await picture());
  await saveFile();
  await waitFor(() => expect(element('reread').textContent).toBe('Checking the file'));
  marks()[0]?.click();
  expect(element('reread').textContent).toBe('Not saved yet');
  release?.();
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(element('reread').textContent).toBe('Not saved yet');
});

test('the list lights up the box of the row it is pointed at, and every row has its own number', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const row = document.querySelector<HTMLElement>('#list [data-role="toggle"]');
  row?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
  expect(element('marks').querySelectorAll('[data-lit]')).toHaveLength(1);
  row?.dispatchEvent(new PointerEvent('pointerout', { bubbles: true }));
  expect(element('marks').querySelectorAll('[data-lit]')).toHaveLength(0);
});

test('the list can switch a place, remove a box by hand and cover a name everywhere', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const row = () => document.querySelector<HTMLElement>('#list [data-role="toggle"]');
  row()?.click();
  expect(covers()).toBe('1 name');
  expect(row()?.getAttribute('aria-pressed')).toBe('false');
  document.querySelector<HTMLElement>('#list [data-role="everywhere"]')?.click();
  expect(area('names').value).toBe('ilse');
  await userEvent.keyboard('n');
  document.querySelector<HTMLElement>('#list [data-role="remove"]')?.click();
  expect(covers()).toBe('1 name');
});

test('names that are typed are covered after a pause without reading again, and the page says which were not found', async () => {
  const read = vi.fn(async () => lines());
  mount({ open: async () => reader(read) });
  await open(await picture());
  const field = area('names');
  field.value = 'dubious\nQuentin Fairweather';
  field.dispatchEvent(new Event('input'));
  await waitFor(() => expect(covers()).toBe('1 mail address, 2 names'));
  expect(read).toHaveBeenCalledTimes(1);
  expect(element('nameinfo').textContent).toBe(
    'dubious: 1, Quentin Fairweather: not found by the reader',
  );
});

test('typing names takes one step of undo, not one for every letter', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const field = area('names');
  for (const text of ['d', 'du', 'dub', 'dubi']) {
    field.value = text;
    field.dispatchEvent(new Event('input'));
  }
  await new Promise((resolve) => setTimeout(resolve, 600));
  button('undo').click();
  expect(button('undo').disabled).toBe(true);
});

test('a box that was changed stays as it is when a name is typed, and a place switched on stays on', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const doubtful = marks().find((mark) => mark.dataset['sort'] === 'unsure');
  doubtful?.click();
  const mail = marks().find((mark) => mark.dataset['sort'] === 'mail');
  mail?.focus();
  await userEvent.keyboard('{Enter}{Shift>}{ArrowRight}{ArrowRight}{/Shift}{Enter}');
  const widths = marks().map((mark) => mark.style.width);
  const on = covers();
  area('names').value = 'Aisha';
  area('names').dispatchEvent(new Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(marks().map((mark) => mark.style.width)).toEqual(widths);
  expect(covers()).toBe(on);
});

test('a file that is not a picture says so, and the page stays usable', async () => {
  mount({ open: async () => reader() });
  const data = new DataTransfer();
  data.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' }));
  chooser().files = data.files;
  chooser().dispatchEvent(new Event('change'));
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
  const data = new DataTransfer();
  data.items.add(await picture());
  chooser().files = data.files;
  chooser().dispatchEvent(new Event('change'));
  await waitFor(() => expect(element('problem').textContent).toContain('could not start'));
  expect(element('work').hidden).toBe(false);
  await userEvent.keyboard('n');
  expect(covers()).toContain('1 box by hand');
  await saveFile();
  await waitFor(() => expect(element('reread').textContent).toContain('not available'));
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
  const data = new DataTransfer();
  data.items.add(await picture());
  chooser().files = data.files;
  chooser().dispatchEvent(new Event('change'));
  await waitFor(() => expect(element('reading').hidden).toBe(false));
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(element('status').textContent).toContain('stopped'));
  expect(element('reading').hidden).toBe(true);
});

test('a picture can be pasted and dropped, and a new picture starts over', async () => {
  mount({ open: async () => reader() });
  const pasted = new DataTransfer();
  pasted.items.add(await picture());
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: pasted, bubbles: true }));
  await waitFor(() => expect(element('status').textContent).toBe('Reading done'));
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
  await waitFor(() => expect(element('status').textContent).toBe('Reading done'));
});

test('full size is switched, and the key for saving shows the result first', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const before = element('frame').hasAttribute('data-full');
  button('zoom').click();
  expect(element('frame').hasAttribute('data-full')).toBe(!before);
  await userEvent.keyboard('{Control>}s{/Control}');
  await waitFor(() => expect(typed('review', HTMLDialogElement).open).toBe(true));
  expect(downloads).toHaveLength(0);
  await userEvent.keyboard('{Escape}');
  expect(typed('review', HTMLDialogElement).open).toBe(false);
});

test('copying shows the result first, puts one PNG on the clipboard where the browser allows it, and checks it', async () => {
  mount({ open: async () => reader((image) => reader2(image)) });
  await open(await picture());
  const written: ClipboardItem[][] = [];
  const write = vi.spyOn(navigator.clipboard, 'write').mockImplementation(async (items) => {
    written.push([...items]);
    const [item] = items;
    const blob = await item?.getType('image/png');
    expect(blob?.type).toBe('image/png');
  });
  button('copy').click();
  await waitFor(() => expect(typed('review', HTMLDialogElement).open).toBe(true));
  expect(button('confirm').textContent).toBe('Copy picture');
  expect(write).not.toHaveBeenCalled();
  button('confirm').click();
  await waitFor(() => expect(element('status').textContent).toBe('Copied'));
  expect(write).toHaveBeenCalledOnce();
  expect(written[0]).toHaveLength(1);
  await waitFor(() => expect(element('reread').textContent).toContain('The boxes are solid'));
});

test('the line beside the save button counts what is covered and says to look', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  expect(element('guide').textContent).toBe(
    '2 covered. Look through the picture yourself. Places are marked to look at.',
  );
  expect(document.querySelector('.limits')?.textContent).toContain('misses many names');
  marks()[0]?.click();
  expect(element('guide').textContent).toContain('1 covered');
});

test('the box that is shown is the box that is painted: found places are wider than the text', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const mail = marks().find((mark) => mark.dataset['sort'] === 'mail');
  const text = 'someone@voorbeeld.test'.length * 9;
  expect(Number.parseFloat(mail?.style.width ?? '0')).toBeCloseTo(((text + 10) / width) * 100, 1);
  const { blob } = await saveFile();
  const { image } = await decode(blob, 'x');
  const edge = Math.floor(20 - 4);
  const at = ((mailBox.y + 8) * width + edge) * 4;
  expect(image.data[at]).toBe(colour[0]);
});

function hold(): { release: () => void } {
  const real = globalThis.createImageBitmap.bind(globalThis);
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(globalThis, 'createImageBitmap').mockImplementationOnce(
    async (source: ImageBitmapSource) => {
      await gate;
      return real(source);
    },
  );
  return { release: () => release() };
}

async function paste(file: File): Promise<void> {
  const data = new DataTransfer();
  data.items.add(file);
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
}

async function plain(side: number): Promise<File> {
  const canvas = new OffscreenCanvas(side, side);
  const context = canvas.getContext('2d');
  if (context !== null) {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, side, side);
  }
  return new File([await canvas.convertToBlob({ type: 'image/png' })], `${side}.png`, {
    type: 'image/png',
  });
}

test('a second picture that is still being opened already ends the save of the first', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  button('save').click();
  const dialog = typed('review', HTMLDialogElement);
  await waitFor(() => expect(dialog.open).toBe(true));
  const held = hold();
  await paste(await plain(100));
  await waitFor(() => expect(dialog.open).toBe(false));
  expect(button('save').disabled).toBe(true);
  await userEvent.keyboard('{Control>}s{/Control}');
  expect(dialog.open).toBe(false);
  expect(element('status').textContent).toBe('Opening');
  held.release();
  await waitFor(() => expect(element('status').textContent).toBe('Reading done'));
  expect(downloads).toHaveLength(0);
});

test('of two pictures opened one after the other, the one opened last is shown', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const held = hold();
  await paste(await plain(100));
  await paste(await plain(120));
  await waitFor(() => expect(typed('picture', HTMLCanvasElement).width).toBe(120));
  held.release();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(typed('picture', HTMLCanvasElement).width).toBe(120);
});

test('a copy that reached the clipboard is never reported as not saved', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  let release = (): void => undefined;
  const write = vi.spyOn(navigator.clipboard, 'write').mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  button('copy').click();
  await waitFor(() => expect(typed('review', HTMLDialogElement).open).toBe(true));
  button('confirm').click();
  await waitFor(() => expect(write).toHaveBeenCalledOnce());
  await paste(await plain(100));
  await waitFor(() => expect(element('status').textContent).toBe('Reading done'));
  release();
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(element('status').textContent).not.toContain('nothing was');
  expect(element('status').textContent).toContain('Copied');
});

test('a drag that is under way when the page is drawn again moves nothing', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  await userEvent.keyboard('n');
  const hand = () => marks().find((mark) => mark.dataset['sort'] === 'hand');
  const box = hand();
  if (box === undefined) {
    throw new Error('no box by hand');
  }
  const left = box.style.left;
  fire(box, 'pointerdown', { clientX: 10, clientY: 10, pointerType: 'mouse' });
  fire(box, 'pointermove', { clientX: 40, clientY: 12, pointerType: 'mouse' });
  area('names').value = 'Aisha';
  area('names').dispatchEvent(new Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 600));
  fire(element('marks'), 'pointerup', { clientX: 90, clientY: 60, pointerType: 'mouse' });
  expect(hand()?.style.left).toBe(left);
  expect(covers()).toContain('1 box by hand');
});

test.each(['pen', 'touch'])(
  'with Draw on, a %s that drags a box moves it and does not uncover it',
  async (pointer) => {
    mount({ open: async () => reader() });
    await open(await picture());
    button('draw').click();
    const mail = marks().find((mark) => mark.dataset['sort'] === 'mail');
    if (mail === undefined) {
      throw new Error('no mail mark');
    }
    const left = mail.style.left;
    fire(mail, 'pointerdown', { clientX: 10, clientY: 10, pointerType: pointer });
    fire(mail, 'pointermove', { clientX: 40, clientY: 14, pointerType: pointer });
    fire(mail, 'pointerup', { clientX: 40, clientY: 14, pointerType: pointer });
    marks()
      .find((mark) => mark.dataset['sort'] === 'mail')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    const after = marks().find((mark) => mark.dataset['sort'] === 'mail');
    expect(after?.style.left).not.toBe(left);
    expect(after?.getAttribute('aria-pressed')).toBe('true');
  },
);

test('a pen that drags a box moves it, also with Draw off', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  const mail = marks().find((mark) => mark.dataset['sort'] === 'mail');
  if (mail === undefined) {
    throw new Error('no mail mark');
  }
  const left = mail.style.left;
  fire(mail, 'pointerdown', { clientX: 10, clientY: 10, pointerType: 'pen' });
  fire(mail, 'pointermove', { clientX: 40, clientY: 14, pointerType: 'pen' });
  fire(mail, 'pointerup', { clientX: 40, clientY: 14, pointerType: 'pen' });
  expect(marks().find((mark) => mark.dataset['sort'] === 'mail')?.style.left).not.toBe(left);
});

test('a typed name is not called not found while the picture is not read', async () => {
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
  area('names').value = 'Marlies';
  area('names').dispatchEvent(new Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(element('nameinfo').textContent).toBe('Marlies: still reading');
  button('stop').click();
  await waitFor(() => expect(element('nameinfo').textContent).toBe('Marlies: not read'));
});

test('after reading was stopped, the line beside Save and the shown result say that it was not read', async () => {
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
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(element('guide').textContent).toContain('The picture was not read.'));
  await userEvent.keyboard('n');
  button('save').click();
  await waitFor(() => expect(typed('review', HTMLDialogElement).open).toBe(true));
  expect(element('verdict').textContent).toContain('The picture was not read.');
});

test('on a narrow screen the result is shown enlarged before saving, and one button shows it whole', async () => {
  mount({ open: async () => reader() });
  await open(await picture());
  button('save').click();
  await waitFor(() => expect(typed('review', HTMLDialogElement).open).toBe(true));
  expect(matchMedia('(max-width: 47.99rem)').matches).toBe(true);
  expect(button('larger').getAttribute('aria-pressed')).toBe('true');
  expect(element('view').hasAttribute('data-large')).toBe(true);
  button('larger').click();
  expect(button('larger').getAttribute('aria-pressed')).toBe('false');
  expect(element('view').hasAttribute('data-large')).toBe(false);
});
