<img src=".github/logo.svg" width="72" height="72" alt="">

# shotcover

Covers mail addresses, tokens and names in a screenshot before it is shared, in the browser.

Not released yet. The page at the address below is a trial version and says so at the top.

## Install and update

Open <https://umpty.github.io/shotcover/>. A reload is the update.

To host it yourself, unpack `shotcover-v<version>.tar.gz` from the [latest release](https://github.com/umpty/shotcover/releases/latest) and serve the directory in it with any web server. Replace the directory to update.

## Usage

Open a picture, or drop or paste one. The page reads it, proposes boxes, and shows a summary and a list of kind and place, never the text:

```
Covered    3 tokens, 1 mail address, 1 phone number, 3 names
Look at    1 word read with doubt, first top left
Read again Nothing of the kinds above is left
```

Look at the picture. Click a box to cover or uncover it, drag to draw one, or use the keyboard. Names that were not found go in the field, one per line, and `Everywhere` on a name covers the same word on the whole picture. Then `Save PNG` or `Copy`.

| Keys | |
|---|---|
| Tab, Shift Tab | Next, previous box or button |
| Space | Cover or uncover the box in focus |
| Arrows | Move the box, a 200th of the width at a time |
| Shift with arrows | Resize the box |
| Alt with arrows | One pixel |
| N | Add a box in the middle |
| Delete | Remove a box made by hand |
| Ctrl or Command Z, with Shift | Undo, redo |
| Ctrl or Command S | Save |
| Escape | Stop reading |

### What it does

- **Covered means gone.** The pixels of a box are overwritten with one flat colour. There is no blur, no layer and no second picture. The saved PNG is written new from the pixels and holds only the chunks IHDR, IDAT and IEND, with no byte after the end, so no thumbnail, profile or text of the original comes along.
- **It reads the saved file again.** The file is decoded, every painted box must be one colour, its structure is walked, and the reader looks again. What it still finds is named by place. The page never says that everything was found and never says that a picture is safe.
- **Nothing leaves the machine.** The page asks for nothing from another origin, also not for the reading engine, which is part of the site. The end to end tests watch every request, also those of the worker, in Chromium, Firefox and WebKit, and fail on one. Nothing is stored.
- **What it is not sure of is shown, not covered:** a card number or IBAN that fails its check, words read with doubt, and places that have the edges of text and no reading.

### What it finds

Mail addresses, tokens (the prefixed ones of common services, JSON web tokens, values after labels such as `token`, `secret` or `password`, passwords in addresses, long mixed strings), card numbers (Luhn), IBANs (mod 97), phone numbers, home paths and user prompts, and names. Names are found after labels (`From:`, `Author:`, `Owner:`), after a greeting or a closing, from the parts of mail addresses and user names, and from the list that you type. A name that appears nowhere with a label, and is not on the list, is not found.

Token patterns follow the rules of [gitleaks](https://github.com/gitleaks/gitleaks) (MIT), loosened where the reader confuses characters.

### How much it finds

Measured on two sets of 25 invented screenshots each (terminals, mail, chat, request headers, config files, a payment page, light and dark, 1x, 2x and 3x, PNG and JPEG), made by `test/corpus/generate.ts`. The place of every secret is known. A secret counts as found when its middle strip is painted in the saved file. The tuning set was used while the rules were written, the holdout set was not. Run in the Chromium of Playwright 1.66.1 on Linux with one processor:

| Kind | Tuning set | Holdout set |
|---|---|---|
| mail address | 40 of 40 | 39 of 40 |
| token | 22 of 28 | 25 of 28 |
| name | 47 of 57 | 45 of 57 |
| IBAN | 9 of 9 | 8 of 9 |
| phone number | 13 of 13 | 13 of 13 |
| card number | 4 of 4 | 4 of 4 |
| home path or prompt | 19 of 19 | 19 of 19 |
| **All** | **154 of 170, 16 missed** | **153 of 170, 17 missed** |
| Painted where nothing secret was | 0 | 0 |

The misses are tokens that the reader got wrong or lost, names that stand alone without a label, and a few lines in small light text on a dark ground. A test fails when a number goes below the floor in `test/corpus/floor.json`. The pictures are made, so these numbers say how it does on screenshots like these. Real screenshots of phones and Windows are not in the set, and only English is read.

In the Linux run above, reading, saving and reading the file again took 3 seconds on average for a picture of 800 by 500 on one processor. A picture of 27 megapixels, read in strips, took 12 seconds in Chromium on a busy Mac. The page is 6 MB compressed, almost all of it the reading engine.

### Limits

- Pictures of more than 100 megapixels are refused with their size. A browser can refuse earlier: Safari limits the size of a canvas.
- English only. Faces, QR codes and handwriting are not looked for.
- A picture with partly transparent pixels is passed through the canvas of the browser, which rounds them. Opaque pixels are exact.
- The picture is converted to sRGB by the browser. A picture in another colour space keeps its look but not its numbers.
- Copying needs a click, and a browser that cannot put a PNG on the clipboard says so.

## Development

```sh
make setup
make dev
make check
```

Vite builds the site. The reading engine is copied from `node_modules` into `engine/` of the site by a plugin in `vite.config.ts`. `make dev` serves it too. See [CONTRIBUTING.md](CONTRIBUTING.md), [docs/brief.md](docs/brief.md) and [docs/architecture.md](docs/architecture.md).

## License

[MIT](LICENSE). The licenses of what is in the site are in [licenses.md](https://umpty.github.io/shotcover/licenses.md).
