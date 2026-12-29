<img src=".github/logo.svg" width="72" height="72" alt="">

# shotcover

Covers mail addresses, tokens and names in a screenshot before it is shared, in the browser.

Not released yet. The page at the address below is a trial version and says so at the top.

## Install and update

Open <https://umpty.org/shotcover/>. A reload is the update.

To host it yourself, unpack `shotcover-v<version>.tar.gz` from the [latest release](https://github.com/umpty/shotcover/releases/latest) and serve the directory in it with any web server. Replace the directory to update.

## What it is, and what it is not

shotcover is a help that saves work. It is not a check. It proposes boxes, you look through the picture, and you decide. On a set of pages that it had not seen it fully covered 102 of 172 places that it looks for, 6 in 10, and names least. Look at everything that you share.

## Usage

Open a picture, or drop or paste one. The page reads it, proposes boxes, and shows a summary and a list of kind and place, never the text:

```
Covered    3 tokens, 1 mail address, 1 phone number, 3 names
Look at    1 word read with doubt, first top left
Saved file Not saved yet
```

Look at the picture. Click a box to cover or uncover it, drag it to move it, drag its corner to resize it, drag on the empty picture to draw one, or use the keyboard. Names that were not found go in the field, one per line, and the page says how many places each one has, or that the reader did not find it. `Everywhere` on a name covers the same word on the whole picture. Then `Save PNG` or `Copy`: the page first shows the picture as it will be written, large, and a second click writes the file.

| Keys | |
|---|---|
| Tab, Shift Tab | Next, previous box or button |
| Space | Cover or uncover the box in focus |
| Enter | Start or end moving the box in focus |
| Arrows, while moving | Move the box, a 200th of the width at a time |
| Shift with arrows, while moving | Resize the box |
| Alt with arrows, while moving | One pixel |
| N | Add a box in the middle, ready to move |
| Delete | Remove a box made by hand |
| Ctrl or Command Z, with Shift | Undo, redo |
| Ctrl or Command S | Show the result, then save |
| Escape | Stop reading, or leave the result |

### What it does

- **Covered means gone.** The pixels of a box are overwritten with one flat colour. There is no blur, no layer and no second picture. The saved PNG is written new from the pixels and holds only the chunks IHDR, IDAT and IEND, with no byte after the end, so no thumbnail, profile or text of the original comes along. The box you see is the box that is painted.
- **Saving belongs to one picture and one state.** The result is shown from a frozen copy with its boxes. A change, or another picture, ends the save that is waiting. Saving is only possible when reading is done, by mouse and by keyboard, and nothing is saved when nothing is covered.
- **What you did wins.** A box that you moved, enlarged, switched or drew is never changed or removed by the page again, whatever you type later. Dragging a box moves it and never uncovers it.
- **It looks at the saved file again, and says only what it looked at.** The file is decoded, every painted box must be one colour, its structure is walked, and the reader looks again. The page never says that nothing is left and never says that a picture is safe: the reader that finds the places is the same one that looks again, so it misses the same things.
- **Nothing leaves the machine.** The page asks for nothing from another origin, also not for the reading engine, which is part of the site. The end to end tests watch every request, also those of the worker, in Chromium, Firefox and WebKit, and fail on one. Nothing is stored.
- **What it is not sure of is shown, not covered:** words read with doubt, and places that have the edges of text and no reading (also text that is turned a quarter).

### What it finds

Mail addresses, tokens (the prefixed ones of common services, JSON web tokens, values after labels such as `token`, `secret`, `password`, `passcode`, `wachtwoord` or `passwort`, codes in groups, passwords in addresses, long mixed strings, and a value under a label that stands alone), card numbers, IBANs, phone numbers in the usual ways of writing them, home paths and user prompts, and names. When a find is only part of a word or of a line, the neighbours that belong to it are taken with it. A card number in groups and an IBAN are covered also when the check fails, because a misread digit breaks the check.

Names are found after labels (`From:`, `Author:`, `Owner:`, `Aan:`, `Von:`) and after greetings, closings and phrases such as `signed in as`, on the sender line of a chat, in mentions, from the parts of mail addresses and user names, from the list that you type (also inside words such as `Marlies's` or `marlies_b`), and next to a known name. A name that stands alone and is on no list is not found.

Not looked for: IP addresses, street addresses, birth dates, customer numbers, faces, QR codes, handwriting. Other languages than English are read worse, and the page says so beside the button.

Token patterns follow the rules of [gitleaks](https://github.com/gitleaks/gitleaks) (MIT), loosened where the reader confuses characters.

### How much it finds

Measured on three sets of invented screenshots, 25, 25 and 26 pictures. The place of every secret is known. A secret counts as fully covered when not one pixel of its ink is left in the saved file. Half covered means that some of its ink is covered and some is not. Run in the Chromium of Playwright 1.66.1 on Linux with one processor, saved through the page:

| Kind | Tuning | Holdout | Review |
|---|---|---|---|
| mail address | 40 of 40 | 39 of 40 | 36 of 40 |
| token | 23 of 28 | 25 of 28 | 26 of 29 |
| name | 52 of 57 | 48 of 57 | 48 of 67 |
| IBAN | 9 of 9 | 9 of 9 | 6 of 7 |
| phone number | 13 of 13 | 13 of 13 | 19 of 21 |
| card number | 4 of 4 | 4 of 4 | 2 of 2 |
| home path or prompt | 19 of 19 | 19 of 19 | 6 of 6 |
| **All, fully covered** | **160 of 170** | **157 of 170** | **143 of 172** |
| Half covered | 5 | 8 | 7 |
| Missed | 5 | 5 | 22 |
| Painted where nothing secret was | 0 | 0 | 6 |

- **Tuning** (`test/corpus/tuning`, made by `test/corpus/generate.ts`): six kinds of page, light and dark, 1x, 2x and 3x, PNG and JPEG. The rules were written on it.
- **Holdout** (`test/corpus/holdout`): the same generator with another seed. The rules were never tuned on it.
- **Review** (`test/corpus/review`): 26 pictures of 26 other kinds of page that the independent review of the first version made (settings pages, invoices in four languages, chats, calendars, a spreadsheet, a phone, a grey small text). The first version covered fully 102 of 172 places on it. Then the rules were tuned on it, so 143 is better than what to expect on pages that nobody has tried.

In one line: on pages it was built for it covers about 9 in 10 of what it looks for, on pages that it had not seen 6 in 10, and names are the weakest. Plan for the 6 in 10.

A test fails when a number goes below the floor in `test/corpus/floor.json`, which is one place under what was measured. The pictures are made, and real screenshots of phones and Windows are not in the sets.

In the same way, on the same three sets, [AutoRedact](https://github.com/karant-dev/AutoRedact) 360fc18 (GPL-3.0, a page and a command line with the same reading engine) changed every pixel of the ink of 66, 68 and 70 places, and it blurs.

In the Linux run above, reading, saving and reading the file again took 3 seconds on average for a picture of 800 by 500 on one processor. A picture of 27 megapixels, read in strips, took 12 seconds in Chromium on a busy Mac. The page is 6 MB compressed, almost all of it the reading engine.

### Limits

- Pictures of more than 40 megapixels are refused before they are decoded, with the size that works. A browser can refuse earlier: Safari limits the size of a canvas, and the page then names the size that works there.
- English only. Faces, QR codes and handwriting are not looked for.
- A picture with partly transparent pixels is passed through the canvas of the browser, which rounds them. Opaque pixels are exact.
- The picture is converted to sRGB by the browser. A picture in another colour space keeps its look but not its numbers.
- Copying needs a click, and a browser that cannot put a PNG on the clipboard says so.
- Printing the page prints no picture.

## Development

```sh
make setup
make dev
make check
```

Vite builds the site. The reading engine is copied from `node_modules` into `engine/` of the site by a plugin in `vite.config.ts`. `make dev` serves it too. See [CONTRIBUTING.md](CONTRIBUTING.md), [docs/brief.md](docs/brief.md) and [docs/architecture.md](docs/architecture.md).

## License

[MIT](LICENSE). The licenses of what is in the site are in [licenses.md](https://umpty.org/shotcover/licenses.md).
