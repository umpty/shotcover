<img src=".github/logo.svg" width="72" height="72" alt="">

# shotcover

Covers mail addresses, tokens and names in a screenshot before it is shared, in the browser.

Not released yet.

## Install and update

Open <https://umpty.org/shotcover/>. A reload is the update.

To host it yourself, unpack `shotcover-v<version>.tar.gz` from the [latest release](https://github.com/umpty/shotcover/releases/latest) and serve the directory in it with any web server. Replace the directory to update.

## What it is, and what it is not

shotcover is a help that saves work. It is not a check. It proposes boxes, you look through the picture, and you decide. It misses many names and some passwords. Look for names, addresses and passwords yourself, and at everything that you share. English only.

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
- **Nothing leaves the machine.** The page asks for nothing from another origin, also not for the reading engine, which is part of the site. Nothing is stored.
- **What it is not sure of is shown, not covered:** words read with doubt, and places that have the edges of text and no reading (also text that is turned a quarter).

### What it finds

Mail addresses, tokens (the prefixed ones of common services, JSON web tokens, values after labels such as `token`, `secret`, `password`, `passcode`, `wachtwoord` or `passwort`, codes in groups, passwords in addresses, long mixed strings, and a value under a label that stands alone), card numbers, IBANs, phone numbers in the usual ways of writing them, home paths and user prompts, and names. When a find is only part of a word or of a line, the neighbours that belong to it are taken with it. A card number in groups and an IBAN are covered also when the check fails, because a misread digit breaks the check.

Names are found after labels (`From:`, `Author:`, `Owner:`, `Aan:`, `Von:`) and after greetings, closings and phrases such as `signed in as`, on the sender line of a chat, in mentions, from the parts of mail addresses and user names, from the list that you type (also inside words such as `Marlies's` or `marlies_b`), and next to a known name. A name that stands alone and is on no list is not found.

Not looked for: IP addresses, street addresses, birth dates, customer numbers, faces, QR codes, handwriting. Other languages than English are read worse, and the page says so beside the button.

Token patterns follow the rules of [gitleaks](https://github.com/gitleaks/gitleaks) (MIT), loosened where the reader confuses characters.

### Time and size

Reading and saving a picture takes some seconds, longer for large ones. The page is 6 MB compressed, almost all of it the reading engine.

### Limits

- Pictures of more than 40 megapixels are refused, with the size that works. A browser can refuse earlier: Safari limits the size of a canvas, and the page then names the size that works there.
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
