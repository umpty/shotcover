# Architecture

## Context

One page, no server. The person gives it a picture (pick, paste, drop) and gets a PNG back (download, clipboard). The page talks to nothing else: every file it needs, the reading engine included, is served by the page itself.

## Components

| Component | Responsible for | May depend on |
|---|---|---|
| `src/page.ts` | The screen: state of the marks, keyboard, pointer, list, the result that is shown before saving, save and copy | everything below |
| `src/read.ts` | The engine: a worker of tesseract.js, strips, enlarging, inverted pass. Gives lines of words with boxes | `passes`, `trusted` |
| `src/passes.ts` | Plan of strips and scale, choice of normal or inverted reading, merging two readings | `geometry` |
| `src/kinds.ts` | Which words are a mail address, token, card, IBAN, phone, home path or name. Pure: lines in, findings out | `geometry`, `passes` |
| `src/unread.ts` | Words read with doubt, and strips with the edges of text that no reading covers | `geometry`, `passes` |
| `src/model.ts` | Marks, history, what is painted. A mark that the person touched is never replaced. Pure | `geometry`, `kinds` |
| `src/pixels.ts` | Painting one flat colour into pixels, and checking that a box is one colour | `geometry` |
| `src/png.ts` | Writing a PNG with header, data and end only, and walking the structure of one | none |
| `src/decode.ts` | Turning a file into pixels, with the orientation applied, refusing what it cannot read and what is too large, from the header of the file when it says so | none |
| `src/verify.ts` | Reading the written file back: structure, pixels under the boxes, what the reader still finds | `decode`, `kinds`, `pixels`, `png` |
| `src/summary.ts` | The words of the summary and the list | `model`, `kinds` |
| `src/trusted.ts` | The one policy of Trusted Types, which allows one address for the worker | none |
| `src/main.ts` | Connects the page to the real reader | `page`, `read` |
| `vite.config.ts` (`engine`) | Writes the engine files under fixed names into the site | none |

## Concurrency

The page thread owns the state. The engine runs in one dedicated worker made by tesseract.js from `engine/worker.js`, and takes one strip at a time. Reading can be stopped (Escape or the button): the strip in progress finishes, the next one is not started. A number, the version, goes up with every picture and every change. Saving takes a frozen copy of the picture and its boxes and paints that copy; the picture of the page is never painted. Anything that bumps the version closes the result that is shown, and an answer that comes back for an older version is thrown away. Saving, copying and the keys for them are closed while a picture is being read or written.

## Data

Nothing is stored. The picture, the marks and the names that the person types live in memory until the page is closed or another picture is opened. There is no storage, no cache, no cookie and no history.

## Flows

1. **Open.** File, paste or drop, then `createImageBitmap` with the orientation of the file, drawn on a canvas and read as `ImageData`. More than 100 megapixels is refused with its size, before anything is read.
2. **Read.** The picture is cut in strips of at most 2000 rows after enlarging (3, 2, 1.5 or 1 times by width). A strip with a dark ground is read inverted, a mixed strip both ways, and the more certain word wins. A line belongs to the strip that holds its middle.
3. **Find.** `kinds.ts` runs on the lines: patterns, checksums (Luhn, mod 97), labels, and the words of names found elsewhere on the picture or typed. The result is a box per word. A found place is painted wider than the word. Finds that fail their check, words read with doubt and strips with text and no reading are marked and not covered.
4. **Decide.** The person switches, draws, moves, resizes, removes. Names typed in the field find again without reading again.
5. **Show.** Save or copy (button or key) is only possible for one picture that is read, and not while a file is being written. With nothing covered it says so and stops. Otherwise the covered boxes are painted into a copy of the pixels, and the copy is shown large in a modal dialog with the line "N covered. Look through the picture yourself." Escape or Back closes it and nothing is written.
6. **Write.** The second click writes a new PNG from the frozen copy: the browser writes it, `bare` cuts it down to IHDR, IDAT and IEND. The file is called `screenshot-covered.png`, never after the original. Copy puts the same PNG on the clipboard in the same click, through a promise inside the clipboard item.
7. **Check.** The written file is decoded, every painted box is checked to be one colour, the structure is walked (only the three chunks, every checksum, no byte after the end), and the reader reads it again. What it still finds is named by place. The text never says that nothing is left. The answer is dropped when the version has moved on.

## Threats

| Asset | Entry point | Trust boundary | Threat | Defence |
|---|---|---|---|---|
| The picture and what is in it | The network | The page and the browser | The picture leaves the machine, by the page or by the worker | No request but to the page itself. The policy has `connect-src 'self'`, `worker-src 'self'` and Trusted Types with one policy that allows one address. The engine files are served by the page and the paths of the engine are set to them. A worker cannot be held by a meta policy, so the end to end tests watch every request of the context, worker included, in three browsers, and fail on one |
| The covered text | The saved file | The file | The text can be recovered | The pixels are overwritten with one colour, there is no layer, no blur and no copy of the original, and the file has only header, data and end. Verified on the written file |
| The covered text | Metadata and trailing bytes | The file | The old picture stays in a thumbnail, a profile or after the end | The file is new, made from the pixels, and cut down to three kinds of chunk. The check walks its structure |
| The person's trust | The summary and the line beside the button | The screen | The page says that all is found, that nothing is left, or that the picture is safe | It counts what is covered and says to look through the picture. It states beside the button how much it covered on pages it had not seen, and that names are found least. The check of the file is worded as what was looked at. A test fails when the words safe or nothing come back |
| The picture of another save | A second picture while one is saved | The page state | Pixels of the first picture are written into the file of the second | A save works on a frozen copy that it owns. The page never paints its own picture. A change or a new picture closes the result and ends the save |
| What the person decided | Typing a name, finding again | The page state | The program changes or removes a box that the person moved, enlarged, switched or drew | A touched mark is kept as it is by `refresh`, and a new find that lies on it is dropped |
| The page | A picture | The decoder of the browser | Hostile picture: huge size, odd format, a crash | Refused above 40 megapixels from the header of the file, before it is decoded, with the size that works. Read in strips. Errors of decoding turned into a reason, nothing but pixels is used from a file |
| The page | A file name | The file name in the download | The name of the file carries into the new one | The new file is always called `screenshot-covered.png` |

Out of scope: a hostile browser extension, a person who looks over the shoulder, and the clipboard after it was filled (other programs can read it).

## Constraints

Supported: current Chromium, Firefox and WebKit (Safari). The reference machine of the measurements is the Linux worker of GitHub for tests and the Mac of the builder for the timings that the README states, each with its name.

| Budget | Target | Measured by |
|---|---|---|
| Site size, compressed | 6.5 MB | `make lint` |
| Largest picture | 40 megapixels | `test/e2e/cover.spec.ts` |
| Requests to another origin | 0 | `test/e2e/network.spec.ts` |

## Design tokens

`src/tokens.css`. Contrast of every pair is tested in `test/unit/tokens.test.ts`.
