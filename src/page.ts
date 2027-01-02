import { decode, Refusal } from './decode.ts';
import { type Box, fromCorners } from './geometry.ts';
import { type Finding, find, nameCounts } from './kinds.ts';
import {
  addHand,
  change,
  fresh,
  type History,
  lookMark,
  type Mark,
  move,
  painted,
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
import { clearInvisible, cover } from './pixels.ts';
import { encodePng } from './png.ts';
import type { Reader } from './read.ts';
import { checked, covered, guide, label, looks, place } from './summary.ts';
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
const dragFrom = 4;
const keys = new Map<string, readonly [number, number]>([
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
]);

function percent(value: number, whole: number): string {
  return `${(value / whole) * 100}%`;
}

/** Keeps the pointer on one element while it is dragged. A pointer that is no longer there is no reason to stop. */
function hold(element: HTMLElement, id: number): void {
  try {
    element.setPointerCapture(id);
  } catch {
    // The pointer is gone already, or it was never real.
  }
}

/** The picture as pixels, drawn on a canvas of a size that every browser can make. */
function paint(target: HTMLCanvasElement, source: ImageData): void {
  const scale = Math.min(
    1,
    previewWidth / source.width,
    Math.sqrt(previewPixels / (source.width * source.height)),
  );
  target.width = Math.max(1, Math.round(source.width * scale));
  target.height = Math.max(1, Math.round(source.height * scale));
  const whole = new OffscreenCanvas(source.width, source.height);
  whole.getContext('2d')?.putImageData(source, 0, 0);
  const context = target.getContext('2d');
  if (context !== null) {
    context.imageSmoothingQuality = 'high';
    context.drawImage(whole, 0, 0, target.width, target.height);
  }
}

type Review = {
  readonly mode: 'save' | 'copy';
  readonly frozen: ImageData;
  readonly boxes: readonly Box[];
  readonly version: number;
};

type Drag = {
  readonly id: number;
  readonly resizing: boolean;
  readonly x: number;
  readonly y: number;
  readonly box: Box;
  readonly button: HTMLElement;
  moved: boolean;
};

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
  const nameInfo = need(doc, 'nameinfo', HTMLParagraphElement);
  const coveredOut = need(doc, 'covered', HTMLElement);
  const looksOut = need(doc, 'looks', HTMLElement);
  const checkOut = need(doc, 'reread', HTMLElement);
  const guideOut = need(doc, 'guide', HTMLElement);
  const reading = need(doc, 'reading', HTMLElement);
  const progress = need(doc, 'progress', HTMLProgressElement);
  const review = need(doc, 'review', HTMLDialogElement);
  const result = need(doc, 'result', HTMLCanvasElement);
  const view = need(doc, 'view', HTMLElement);
  const verdict = need(doc, 'verdict', HTMLElement);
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
    confirm: need(doc, 'confirm', HTMLButtonElement),
    back: need(doc, 'back', HTMLButtonElement),
    larger: need(doc, 'larger', HTMLButtonElement),
  };

  let image: ImageData | undefined;
  let lines: Line[] = [];
  let doubts: Mark[] = [];
  let history: History = fresh;
  let reader: Promise<Reader> | undefined;
  let stop = new AbortController();
  let busy = false;
  let working = false;
  /** True once the picture has been read to the end. */
  let complete = false;
  let opening = false;
  /** Only the picture that was opened last is taken. */
  let asked = 0;
  let drawing = false;
  /** Goes up with every picture and every change, so that an answer about an older state is thrown away. */
  let version = 0;
  let open: Review | undefined;
  let moving: number | undefined;
  let drag: Drag | undefined;
  let touched = false;
  let origin: { x: number; y: number } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const draft = doc.createElement('div');
  draft.dataset['draft'] = '';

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
  /** Saving and copying are possible for one picture that is read, when nothing else is going on. */
  const ready = (): boolean => image !== undefined && !working && !busy && !opening;

  function guards(): void {
    buttons.save.disabled = !ready();
    buttons.copy.disabled = !ready();
    buttons.add.disabled = image === undefined;
    buttons.undo.disabled = history.past.length === 0;
    buttons.redo.disabled = history.future.length === 0;
  }

  function describe(mark: Mark, index: number): string {
    return `${label(mark)} ${index + 1}, ${place(mark.box, size())}`;
  }

  function closeReview(): void {
    open = undefined;
    if (review.open) {
      review.close();
    }
  }

  function ordered(): Mark[] {
    return [...history.now.marks].sort(
      (one, other) => one.box.y - other.box.y || one.box.x - other.box.x,
    );
  }

  const guideText = (): string => guide(history.now.marks, size(), !complete && !working);

  function draw(): void {
    drag = undefined;
    const focused =
      doc.activeElement instanceof HTMLElement ? doc.activeElement.dataset['id'] : undefined;
    const { width, height } = size();
    const all = ordered();
    marks.replaceChildren(
      ...all.map((mark, index) => {
        const box = doc.createElement('button');
        const shown = painted(mark, size());
        box.type = 'button';
        box.dataset['id'] = String(mark.id);
        box.dataset['sort'] = mark.sort;
        box.setAttribute('aria-pressed', String(mark.on));
        box.setAttribute('aria-label', describe(mark, index));
        if (moving === mark.id) {
          box.dataset['moving'] = '';
        }
        box.style.left = percent(shown.x, width);
        box.style.top = percent(shown.y, height);
        box.style.width = percent(shown.w, width);
        box.style.height = percent(shown.h, height);
        const handle = doc.createElement('span');
        handle.dataset['handle'] = '';
        handle.setAttribute('aria-hidden', 'true');
        box.append(handle);
        return box;
      }),
    );
    list.replaceChildren(
      ...all.map((mark, index) => {
        const item = doc.createElement('li');
        item.dataset['id'] = String(mark.id);
        const button = doc.createElement('button');
        button.type = 'button';
        button.dataset['id'] = String(mark.id);
        button.dataset['role'] = 'toggle';
        button.setAttribute('aria-pressed', String(mark.on));
        button.textContent = describe(mark, index);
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
    const open = looks(all, size());
    coveredOut.textContent = covered(all);
    looksOut.textContent = open ?? 'Nothing marked';
    guideOut.textContent = guideText();
    if (open === undefined) {
      looksOut.removeAttribute('data-state');
    } else {
      looksOut.dataset['state'] = 'bad';
    }
    if (focused !== undefined) {
      marks.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus();
    }
    guards();
  }

  const narrow = (): boolean =>
    doc.defaultView?.matchMedia('(max-width: 47.99rem)').matches === true;

  function enlarge(large: boolean): void {
    buttons.larger.setAttribute('aria-pressed', String(large));
    view.toggleAttribute('data-large', large);
  }

  /** Every change of the state ends a save that is waiting and drops what was said about the saved file. */
  function apply(next: History): void {
    version++;
    closeReview();
    history = next;
    checkOut.textContent = 'Not saved yet';
    checkOut.removeAttribute('data-state');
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
    tellNames(found);
    decide(refresh(history.now, found, doubts));
  }

  function tellNames(found: readonly Finding[]): void {
    const none = complete ? 'not found by the reader' : working ? 'still reading' : 'not read';
    nameInfo.textContent = nameCounts(found, nameList())
      .map(({ name, count }) => `${name}: ${complete && count > 0 ? count : none}`)
      .join(', ');
  }

  function preview(source: ImageData): void {
    paint(picture, source);
    frame.style.setProperty(
      '--full-width',
      `${source.width / (doc.defaultView?.devicePixelRatio ?? 1)}px`,
    );
    frame.style.aspectRatio = `${source.width} / ${source.height}`;
    buttons.zoom.setAttribute('aria-pressed', String(narrow()));
    frame.toggleAttribute('data-full', narrow());
  }

  async function load(blob: Blob, name: string): Promise<void> {
    fail('');
    const mine = ++asked;
    opening = true;
    closeReview();
    guards();
    say('Opening');
    let loaded: Awaited<ReturnType<typeof decode>>;
    try {
      loaded = await decode(blob, name);
    } catch (cause) {
      if (mine === asked) {
        opening = false;
        guards();
        say('');
        fail(cause instanceof Refusal ? cause.message : 'This file could not be read');
      }
      return;
    }
    if (mine !== asked) {
      return;
    }
    opening = false;
    stop.abort();
    version++;
    image = loaded.image;
    complete = false;
    lines = [];
    doubts = [];
    moving = undefined;
    history = fresh;
    names.value = '';
    nameInfo.textContent = '';
    start.hidden = true;
    work.hidden = false;
    preview(image);
    working = true;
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
        complete = true;
        lines = found;
        doubts = [
          ...unsure(lines).map((box) => lookMark(box, 'unsure')),
          ...unread(target, lines).map((box) => lookMark(box, 'unread')),
        ];
        findAgain();
        history = { ...history, past: [], future: [] };
        guards();
        say('Reading done');
      }
    } catch (cause) {
      if (mine.signal.aborted) {
        say(image === target ? 'Reading stopped, add boxes by hand' : '');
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
        tellNames(find(lines, { names: nameList() }));
        draw();
      }
    }
  }

  /** Shows the picture as it will be written, from a frozen copy with its boxes. The file is written by a second click. */
  function showReview(mode: 'save' | 'copy'): void {
    if (image === undefined || !ready()) {
      return;
    }
    const boxes = toCover(history.now, size());
    if (boxes.length === 0) {
      say('Nothing is covered, so there is nothing to save');
      return;
    }
    if (
      mode === 'copy' &&
      (typeof ClipboardItem !== 'function' || navigator.clipboard === undefined)
    ) {
      fail('Copying is not available here, save instead');
      return;
    }
    fail('');
    const frozen = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
    cover(frozen, boxes);
    clearInvisible(frozen);
    open = { mode, frozen, boxes, version };
    paint(result, frozen);
    enlarge(narrow());
    verdict.textContent = guideText();
    buttons.confirm.textContent = mode === 'save' ? 'Save file' : 'Copy picture';
    review.showModal();
  }

  async function check(blob: Blob, boxes: readonly Box[], mine: number): Promise<void> {
    checkOut.textContent = 'Checking the file';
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
        : (made) => target.read(made, () => undefined, new AbortController().signal),
      nameList(),
    );
    if (version !== mine) {
      return;
    }
    const outcome = checked(report, size());
    checkOut.textContent = outcome.text;
    if (outcome.bad) {
      checkOut.dataset['state'] = 'bad';
    } else {
      checkOut.removeAttribute('data-state');
    }
  }

  async function confirm(): Promise<void> {
    const mine = open;
    if (mine === undefined || mine.version !== version || busy) {
      closeReview();
      return;
    }
    busy = true;
    guards();
    try {
      const written = encodePng(mine.frozen);
      if (mine.mode === 'copy') {
        const item = typeof ClipboardItem === 'function' ? ClipboardItem : undefined;
        if (item === undefined) {
          throw new Error('no clipboard');
        }
        await navigator.clipboard.write([new item({ 'image/png': written })]);
      }
      const blob = await written;
      const current = open === mine && mine.version === version;
      if (mine.mode === 'save' && !current) {
        say('Changed while saving, nothing was saved');
        return;
      }
      if (mine.mode === 'save') {
        const link = doc.createElement('a');
        const address = URL.createObjectURL(blob);
        link.href = address;
        link.download = 'screenshot-covered.png';
        doc.body.append(link);
        link.click();
        link.remove();
        say(`Saved ${link.download}`);
        closeReview();
        await check(blob, mine.boxes, mine.version);
        URL.revokeObjectURL(address);
      } else {
        say(current ? 'Copied' : 'Copied the picture that was shown before');
        closeReview();
        await check(blob, mine.boxes, mine.version);
      }
    } catch {
      closeReview();
      fail(
        mine.mode === 'save' ? 'The picture could not be saved' : 'The picture could not be copied',
      );
    } finally {
      busy = false;
      guards();
    }
  }

  function add(): void {
    if (image === undefined) {
      return;
    }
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
    moving = added?.id;
    decide(state);
    if (added !== undefined) {
      marks.querySelector<HTMLElement>(`[data-id="${added.id}"]`)?.focus();
      say('Moving: arrows move, Shift and arrows resize, Enter is done');
    }
  }

  function idOf(target: EventTarget | null): number | undefined {
    const element = target instanceof HTMLElement ? target.closest<HTMLElement>('[data-id]') : null;
    const id = element?.dataset['id'];
    return id === undefined ? undefined : Number(id);
  }

  function imageDelta(dx: number, dy: number): { x: number; y: number } {
    const rect = marks.getBoundingClientRect();
    const { width, height } = size();
    return { x: (dx / rect.width) * width, y: (dy / rect.height) * height };
  }

  marks.addEventListener('click', (event) => {
    if (touched && event.detail !== 0) {
      touched = false;
      return;
    }
    const id = idOf(event.target);
    if (id === undefined) {
      return;
    }
    const pointer = event.detail === 0 ? 'key' : lastPointer;
    if (pointer === 'touch') {
      say('A covered place is switched in the list');
      return;
    }
    decide(toggle(history.now, id));
  });

  let lastPointer = 'mouse';

  marks.addEventListener('keydown', (event) => {
    const id = idOf(event.target);
    if (id === undefined) {
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      moving = moving === id ? undefined : id;
      draw();
      say(moving === id ? 'Moving: arrows move, Shift and arrows resize, Enter is done' : '');
      return;
    }
    if (event.key === 'Escape' && moving !== undefined) {
      moving = undefined;
      draw();
      return;
    }
    const step = keys.get(event.key);
    if (step !== undefined && moving === id) {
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

  marks.addEventListener('pointerdown', (event) => {
    lastPointer = event.pointerType;
    touched = false;
    if (event.button !== 0) {
      return;
    }
    const id = idOf(event.target);
    const drags = drawing || event.pointerType !== 'touch';
    if (id !== undefined && drags && event.target instanceof HTMLElement) {
      const button = event.target.closest<HTMLElement>('button[data-id]');
      const mark = history.now.marks.find((candidate) => candidate.id === id);
      if (button !== null && mark !== undefined) {
        drag = {
          id,
          resizing: event.target.hasAttribute('data-handle'),
          x: event.clientX,
          y: event.clientY,
          box: mark.box,
          button,
          moved: false,
        };
        hold(button, event.pointerId);
      }
      return;
    }
    if (event.target !== marks || (event.pointerType !== 'mouse' && !drawing)) {
      return;
    }
    origin = toImage(event);
    hold(marks, event.pointerId);
  });

  const toImage = (event: PointerEvent): { x: number; y: number } => {
    const rect = marks.getBoundingClientRect();
    const { width, height } = size();
    return {
      x: Math.min(width, Math.max(0, ((event.clientX - rect.left) / rect.width) * width)),
      y: Math.min(height, Math.max(0, ((event.clientY - rect.top) / rect.height) * height)),
    };
  };

  marks.addEventListener('pointermove', (event) => {
    if (drag !== undefined) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < dragFrom) {
        return;
      }
      drag.moved = true;
      const delta = imageDelta(dx, dy);
      const { width, height } = size();
      const mark = history.now.marks.find((candidate) => candidate.id === drag?.id);
      if (mark !== undefined) {
        const shown = painted({ ...mark, box: drag.box }, size());
        const box = drag.resizing
          ? { ...shown, w: Math.max(2, shown.w + delta.x), h: Math.max(2, shown.h + delta.y) }
          : { ...shown, x: shown.x + delta.x, y: shown.y + delta.y };
        drag.button.style.left = percent(box.x, width);
        drag.button.style.top = percent(box.y, height);
        drag.button.style.width = percent(box.w, width);
        drag.button.style.height = percent(box.h, height);
      }
      return;
    }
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
    if (drag !== undefined) {
      const done = drag;
      drag = undefined;
      if (done.moved) {
        touched = true;
        const delta = imageDelta(event.clientX - done.x, event.clientY - done.y);
        decide(
          done.resizing
            ? resize(history.now, done.id, delta.x, delta.y, size())
            : move(history.now, done.id, delta.x, delta.y, size()),
        );
        setTimeout(() => {
          touched = false;
        });
      }
      return;
    }
    if (origin === undefined) {
      return;
    }
    const end = toImage(event);
    const box = fromCorners(origin.x, origin.y, end.x, end.y);
    origin = undefined;
    draft.remove();
    if (box.w >= 4 && box.h >= 4) {
      decide(addHand(history.now, box));
    }
  });

  marks.addEventListener('pointercancel', () => {
    if (drag !== undefined) {
      drag = undefined;
      draw();
    }
    origin = undefined;
    draft.remove();
  });

  list.addEventListener('click', (event) => {
    const id = idOf(event.target);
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

  const light = (event: Event, on: boolean) => {
    const id = idOf(event.target);
    for (const lit of marks.querySelectorAll('[data-lit]')) {
      lit.removeAttribute('data-lit');
    }
    if (on && id !== undefined) {
      marks.querySelector(`[data-id="${id}"]`)?.toggleAttribute('data-lit', true);
    }
  };
  list.addEventListener('pointerover', (event) => light(event, true));
  list.addEventListener('pointerout', (event) => light(event, false));
  list.addEventListener('focusin', (event) => light(event, true));
  list.addEventListener('focusout', (event) => light(event, false));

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
    version++;
    closeReview();
    asked++;
    opening = false;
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
  buttons.save.addEventListener('click', () => showReview('save'));
  buttons.copy.addEventListener('click', () => showReview('copy'));
  buttons.confirm.addEventListener('click', () => void confirm());
  buttons.back.addEventListener('click', closeReview);
  buttons.larger.addEventListener('click', () => enlarge(!view.hasAttribute('data-large')));
  review.addEventListener('close', () => {
    open = undefined;
  });
  names.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(findAgain, 250);
  });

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
      if (review.open) {
        return;
      }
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
        showReview('save');
      } else if (!command && !typing && event.key.toLowerCase() === 'n' && image !== undefined) {
        event.preventDefault();
        add();
      }
    },
    { signal: life.signal },
  );
  guards();
  return () => {
    clearTimeout(timer);
    life.abort();
  };
}
