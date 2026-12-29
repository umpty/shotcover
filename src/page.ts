import { decode, Refusal } from './decode.ts';
import { type Box, fromCorners } from './geometry.ts';
import { find } from './kinds.ts';
import {
  addHand,
  change,
  fresh,
  type History,
  lookMark,
  type Mark,
  move,
  redo,
  refresh,
  remove,
  resize,
  type Size,
  toCover,
  toggle,
  undo,
} from './model.ts';
import type { Line } from './passes.ts';
import { clearInvisible, cover, lift, put } from './pixels.ts';
import { encodePng } from './png.ts';
import type { Reader } from './read.ts';
import { covered, label, looks, place, reread } from './summary.ts';
import { unread, unsure } from './unread.ts';
import { verify } from './verify.ts';

export type Services = { readonly open: () => Promise<Reader> };

function need<T extends Element>(doc: Document, id: string, type: new () => T): T {
  const element = doc.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`the page has no #${id}`);
  }
  return element;
}

const previewWidth = 2400;
const previewPixels = 12_000_000;
const keys = new Map<string, readonly [number, number]>([
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
]);

function percent(value: number, whole: number): string {
  return `${(value / whole) * 100}%`;
}

/** Wires the page. Everything the person sees comes from the history of marks and from the last reading. */
export function start(doc: Document, services: Services): () => void {
  const life = new AbortController();
  const start = need(doc, 'start', HTMLElement);
  const work = need(doc, 'work', HTMLElement);
  const problem = need(doc, 'problem', HTMLParagraphElement);
  const status = need(doc, 'status', HTMLParagraphElement);
  const file = need(doc, 'file', HTMLInputElement);
  const picture = need(doc, 'picture', HTMLCanvasElement);
  const frame = need(doc, 'frame', HTMLElement);
  const marks = need(doc, 'marks', HTMLElement);
  const list = need(doc, 'list', HTMLUListElement);
  const names = need(doc, 'names', HTMLTextAreaElement);
  const coveredOut = need(doc, 'covered', HTMLElement);
  const looksOut = need(doc, 'looks', HTMLElement);
  const rereadOut = need(doc, 'reread', HTMLElement);
  const reading = need(doc, 'reading', HTMLElement);
  const progress = need(doc, 'progress', HTMLProgressElement);
  const buttons = {
    open: need(doc, 'open', HTMLButtonElement),
    add: need(doc, 'add', HTMLButtonElement),
    draw: need(doc, 'draw', HTMLButtonElement),
    undo: need(doc, 'undo', HTMLButtonElement),
    redo: need(doc, 'redo', HTMLButtonElement),
    zoom: need(doc, 'zoom', HTMLButtonElement),
    again: need(doc, 'again', HTMLButtonElement),
    stop: need(doc, 'stop', HTMLButtonElement),
    save: need(doc, 'save', HTMLButtonElement),
    copy: need(doc, 'copy', HTMLButtonElement),
  };

  let image: ImageData | undefined;
  let title = 'picture';
  let lines: Line[] = [];
  let history: History = fresh;
  let reader: Promise<Reader> | undefined;
  let stop = new AbortController();
  let busy = false;
  let working = false;
  let drawing = false;

  const size = (): Size => ({ width: image?.width ?? 1, height: image?.height ?? 1 });
  const nameList = (): string[] =>
    names.value
      .split(/\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '');
  const say = (text: string) => {
    status.textContent = text;
  };
  const fail = (text: string) => {
    problem.textContent = text;
  };
  const engine = (): Promise<Reader> => {
    reader ??= services.open();
    return reader;
  };

  function guards(): void {
    const loaded = image !== undefined;
    buttons.save.disabled = !loaded || busy || working;
    buttons.copy.disabled = !loaded || busy || working;
    buttons.add.disabled = !loaded;
    buttons.undo.disabled = history.past.length === 0;
    buttons.redo.disabled = history.future.length === 0;
  }

  function describe(mark: Mark): string {
    return `${label(mark)}, ${place(mark.box, size())}`;
  }

  function draw(): void {
    const focused =
      doc.activeElement instanceof HTMLElement ? doc.activeElement.dataset['id'] : undefined;
    const { width, height } = size();
    const { marks: all } = history.now;
    marks.replaceChildren(
      ...[...all]
        .sort((one, other) => one.box.y - other.box.y || one.box.x - other.box.x)
        .map((mark) => {
          const box = doc.createElement('button');
          box.type = 'button';
          box.dataset['id'] = String(mark.id);
          box.dataset['sort'] = mark.sort;
          box.setAttribute('aria-pressed', String(mark.on));
          box.setAttribute('aria-label', describe(mark));
          box.style.left = percent(mark.box.x, width);
          box.style.top = percent(mark.box.y, height);
          box.style.width = percent(mark.box.w, width);
          box.style.height = percent(mark.box.h, height);
          return box;
        }),
    );
    list.replaceChildren(
      ...[...all]
        .sort((one, other) => one.box.y - other.box.y || one.box.x - other.box.x)
        .map((mark) => {
          const item = doc.createElement('li');
          const button = doc.createElement('button');
          button.type = 'button';
          button.dataset['id'] = String(mark.id);
          button.dataset['role'] = 'toggle';
          button.setAttribute('aria-pressed', String(mark.on));
          button.textContent = describe(mark);
          item.append(button);
          if (mark.sort === 'name' && mark.word !== undefined) {
            const everywhere = doc.createElement('button');
            everywhere.type = 'button';
            everywhere.dataset['id'] = String(mark.id);
            everywhere.dataset['role'] = 'everywhere';
            everywhere.textContent = 'Everywhere';
            item.append(everywhere);
          }
          if (!mark.auto) {
            const drop = doc.createElement('button');
            drop.type = 'button';
            drop.dataset['id'] = String(mark.id);
            drop.dataset['role'] = 'remove';
            drop.textContent = 'Remove';
            item.append(drop);
          }
          return item;
        }),
    );
    coveredOut.textContent = covered(all);
    looksOut.textContent = looks(all, size()) ?? 'Nothing marked';
    if (focused !== undefined) {
      marks.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus();
    }
    guards();
  }

  function apply(next: History): void {
    history = next;
    rereadOut.textContent = 'After saving';
    rereadOut.removeAttribute('data-state');
    draw();
  }

  function decide(state: ReturnType<typeof refresh>): void {
    apply(change(history, state));
  }

  function findAgain(): void {
    if (image === undefined) {
      return;
    }
    const found = find(lines, { names: nameList() });
    const extra = [
      ...unsure(lines).map((box) => lookMark(box, 'unsure')),
      ...unread(image, lines).map((box) => lookMark(box, 'unread')),
    ];
    decide(refresh(history.now, found, extra));
  }

  function preview(source: ImageData): void {
    const scale = Math.min(
      1,
      previewWidth / source.width,
      Math.sqrt(previewPixels / (source.width * source.height)),
    );
    picture.width = Math.max(1, Math.round(source.width * scale));
    picture.height = Math.max(1, Math.round(source.height * scale));
    const whole = new OffscreenCanvas(source.width, source.height);
    whole.getContext('2d')?.putImageData(source, 0, 0);
    const context = picture.getContext('2d');
    if (context !== null) {
      context.imageSmoothingQuality = 'high';
      context.drawImage(whole, 0, 0, picture.width, picture.height);
    }
    frame.style.setProperty(
      '--full-width',
      `${source.width / (doc.defaultView?.devicePixelRatio ?? 1)}px`,
    );
    frame.style.aspectRatio = `${source.width} / ${source.height}`;
  }

  async function load(blob: Blob, name: string): Promise<void> {
    fail('');
    stop.abort();
    try {
      const loaded = await decode(blob, name);
      image = loaded.image;
      title =
        name
          .replace(/\.[^.]*$/, '')
          .replace(/[^\w.-]+/g, '-')
          .slice(0, 60) || 'picture';
    } catch (cause) {
      fail(cause instanceof Refusal ? cause.message : 'This file could not be read');
      return;
    }
    lines = [];
    history = fresh;
    start.hidden = true;
    work.hidden = false;
    preview(image);
    apply(fresh);
    say('');
    await read(image);
  }

  async function read(target: ImageData): Promise<void> {
    stop = new AbortController();
    const mine = stop;
    reading.hidden = false;
    working = true;
    guards();
    progress.value = 0;
    say('Reading');
    try {
      const found = await (await engine()).read(
        target,
        (share) => {
          progress.value = share;
        },
        mine.signal,
      );
      if (image === target) {
        lines = found;
        findAgain();
        history = { ...history, past: [], future: [] };
        guards();
        say('Read');
      }
    } catch (cause) {
      if (mine.signal.aborted) {
        say(image === target ? 'Stopped, add boxes by hand' : '');
      } else {
        say('');
        fail('The reader could not start. Boxes by hand still work');
        reader = undefined;
        void cause;
      }
    } finally {
      if (stop === mine) {
        reading.hidden = true;
        working = false;
        guards();
      }
    }
  }

  async function produce(): Promise<{ blob: Blob; boxes: Box[] }> {
    if (image === undefined) {
      throw new Error('no picture');
    }
    const boxes = toCover(history.now, size());
    const patches = lift(image, boxes);
    try {
      cover(image, boxes);
      clearInvisible(image);
      return { blob: await encodePng(image), boxes };
    } finally {
      put(image, patches);
    }
  }

  async function check(blob: Blob, boxes: Box[]): Promise<void> {
    rereadOut.textContent = 'Reading the file';
    let handle: Reader | undefined;
    try {
      handle = await engine();
    } catch {
      handle = undefined;
    }
    const target = handle;
    const report = await verify(
      blob,
      boxes,
      target === undefined
        ? undefined
        : (result) => target.read(result, () => undefined, new AbortController().signal),
      nameList(),
    );
    const outcome = reread(report, size());
    rereadOut.textContent = outcome.text;
    if (outcome.bad) {
      rereadOut.dataset['state'] = 'bad';
    } else {
      rereadOut.removeAttribute('data-state');
    }
  }

  async function save(): Promise<void> {
    if (image === undefined || busy) {
      return;
    }
    busy = true;
    guards();
    fail('');
    try {
      const { blob, boxes } = await produce();
      const link = doc.createElement('a');
      const address = URL.createObjectURL(blob);
      link.href = address;
      link.download = `${title}-covered.png`;
      doc.body.append(link);
      link.click();
      link.remove();
      say(`Saved ${link.download}`);
      await check(blob, boxes);
      URL.revokeObjectURL(address);
    } catch {
      fail('The picture could not be saved');
    } finally {
      busy = false;
      guards();
    }
  }

  async function copy(): Promise<void> {
    if (image === undefined || busy) {
      return;
    }
    const item = typeof ClipboardItem === 'function' ? ClipboardItem : undefined;
    if (item === undefined || navigator.clipboard === undefined) {
      fail('Copying is not available here, save instead');
      return;
    }
    const ready = produce();
    busy = true;
    guards();
    fail('');
    try {
      await navigator.clipboard.write([new item({ 'image/png': ready.then((made) => made.blob) })]);
      say('Copied');
      const made = await ready;
      await check(made.blob, made.boxes);
    } catch {
      fail('The picture could not be copied');
    } finally {
      busy = false;
      guards();
    }
  }

  function add(): void {
    const { width, height } = size();
    const w = Math.max(8, Math.round(width / 5));
    const h = Math.max(8, Math.round(height / 12));
    const state = addHand(history.now, {
      x: Math.round((width - w) / 2),
      y: Math.round((height - h) / 2),
      w,
      h,
    });
    const added = state.marks.at(-1);
    decide(state);
    if (added !== undefined) {
      marks.querySelector<HTMLElement>(`[data-id="${added.id}"]`)?.focus();
    }
  }

  function markOf(target: EventTarget | null): number | undefined {
    const id = target instanceof HTMLElement ? target.dataset['id'] : undefined;
    return id === undefined ? undefined : Number(id);
  }

  marks.addEventListener('click', (event) => {
    const id = markOf(event.target);
    if (id !== undefined) {
      decide(toggle(history.now, id));
    }
  });

  marks.addEventListener('keydown', (event) => {
    const id = markOf(event.target);
    const step = keys.get(event.key);
    if (id === undefined) {
      return;
    }
    if (step !== undefined) {
      event.preventDefault();
      const { width } = size();
      const unit = event.altKey ? 1 : Math.max(1, Math.round(width / 200));
      const [dx, dy] = step;
      decide(
        event.shiftKey
          ? resize(history.now, id, dx * unit, dy * unit, size())
          : move(history.now, id, dx * unit, dy * unit, size()),
      );
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      decide(remove(history.now, id));
      marks.querySelector<HTMLElement>('[data-id]')?.focus();
    }
  });

  list.addEventListener('click', (event) => {
    const id = markOf(event.target);
    const role = event.target instanceof HTMLElement ? event.target.dataset['role'] : undefined;
    const mark = history.now.marks.find((candidate) => candidate.id === id);
    if (id === undefined || mark === undefined) {
      return;
    }
    if (role === 'toggle') {
      decide(toggle(history.now, id));
      list.querySelector<HTMLElement>(`[data-id="${id}"][data-role="toggle"]`)?.focus();
    } else if (role === 'remove') {
      decide(remove(history.now, id));
    } else if (role === 'everywhere' && mark.word !== undefined) {
      names.value = `${names.value.trimEnd()}${names.value.trim() === '' ? '' : '\n'}${mark.word}`;
      findAgain();
    }
  });

  let origin: { x: number; y: number } | undefined;
  const toImage = (event: PointerEvent): { x: number; y: number } => {
    const rect = marks.getBoundingClientRect();
    const { width, height } = size();
    return {
      x: Math.min(width, Math.max(0, ((event.clientX - rect.left) / rect.width) * width)),
      y: Math.min(height, Math.max(0, ((event.clientY - rect.top) / rect.height) * height)),
    };
  };
  const draft = doc.createElement('div');
  draft.dataset['draft'] = '';
  marks.addEventListener('pointerdown', (event) => {
    if (
      event.target !== marks ||
      (event.pointerType !== 'mouse' && !drawing) ||
      event.button !== 0
    ) {
      return;
    }
    origin = toImage(event);
    marks.setPointerCapture(event.pointerId);
  });
  marks.addEventListener('pointermove', (event) => {
    if (origin === undefined) {
      return;
    }
    const here = toImage(event);
    const { width, height } = size();
    const box = fromCorners(origin.x, origin.y, here.x, here.y);
    draft.style.left = percent(box.x, width);
    draft.style.top = percent(box.y, height);
    draft.style.width = percent(box.w, width);
    draft.style.height = percent(box.h, height);
    marks.append(draft);
  });
  marks.addEventListener('pointerup', (event) => {
    if (origin === undefined) {
      return;
    }
    const box = fromCorners(origin.x, origin.y, toImage(event).x, toImage(event).y);
    origin = undefined;
    draft.remove();
    if (box.w >= 4 && box.h >= 4) {
      decide(addHand(history.now, box));
    }
  });
  marks.addEventListener('pointercancel', () => {
    origin = undefined;
    draft.remove();
  });

  buttons.open.addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    const [chosen] = file.files ?? [];
    file.value = '';
    if (chosen !== undefined) {
      void load(chosen, chosen.name);
    }
  });
  buttons.again.addEventListener('click', () => {
    stop.abort();
    image = undefined;
    lines = [];
    history = fresh;
    work.hidden = true;
    start.hidden = false;
    say('');
    guards();
    buttons.open.focus();
  });
  buttons.add.addEventListener('click', add);
  buttons.draw.addEventListener('click', () => {
    drawing = !drawing;
    buttons.draw.setAttribute('aria-pressed', String(drawing));
    marks.toggleAttribute('data-draw', drawing);
  });
  buttons.undo.addEventListener('click', () => apply(undo(history)));
  buttons.redo.addEventListener('click', () => apply(redo(history)));
  buttons.zoom.addEventListener('click', () => {
    const full = buttons.zoom.getAttribute('aria-pressed') !== 'true';
    buttons.zoom.setAttribute('aria-pressed', String(full));
    frame.toggleAttribute('data-full', full);
  });
  buttons.stop.addEventListener('click', () => stop.abort());
  buttons.save.addEventListener('click', () => void save());
  buttons.copy.addEventListener('click', () => void copy());
  names.addEventListener('input', () => findAgain());

  doc.addEventListener('dragover', (event) => event.preventDefault(), { signal: life.signal });
  doc.addEventListener(
    'drop',
    (event) => {
      event.preventDefault();
      const [dropped] = event.dataTransfer?.files ?? [];
      if (dropped !== undefined) {
        void load(dropped, dropped.name);
      }
    },
    { signal: life.signal },
  );
  doc.addEventListener(
    'paste',
    (event) => {
      const item = [...(event.clipboardData?.items ?? [])].find(
        (entry) => entry.kind === 'file' && entry.type.startsWith('image/'),
      );
      const pasted = item?.getAsFile();
      if (pasted !== null && pasted !== undefined) {
        event.preventDefault();
        void load(pasted, 'pasted');
      }
    },
    { signal: life.signal },
  );
  doc.addEventListener(
    'keydown',
    (event) => {
      const typing =
        event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement;
      const command = event.ctrlKey || event.metaKey;
      if (event.key === 'Escape') {
        stop.abort();
      } else if (command && event.key.toLowerCase() === 'z' && !typing) {
        event.preventDefault();
        apply(event.shiftKey ? redo(history) : undo(history));
      } else if (command && event.key.toLowerCase() === 'y' && !typing) {
        event.preventDefault();
        apply(redo(history));
      } else if (command && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      } else if (!command && !typing && event.key.toLowerCase() === 'n' && image !== undefined) {
        event.preventDefault();
        add();
      }
    },
    { signal: life.signal },
  );
  guards();
  return () => life.abort();
}
