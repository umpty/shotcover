# Brief

| Field | Value |
|---|---|
| Size | application |
| Blueprint | [web-app.md](https://github.com/umpty/handbook/blob/main/blueprints/web-app.md), without a server: [web.md](https://github.com/umpty/handbook/blob/main/web.md) |
| Stack | web |
| Owner | ssl |

## Problem

A screenshot that is shared often shows what it should not: a mail address, a token in a terminal, the name of a colleague. The tools that find such things by themselves are tied to one system or may not be used (see below). The tools in the browser leave all the finding to the person, or look for one kind only. And almost every tool offers blur, which can be read back for a known font.

## Users

People who share screenshots in bug reports, chats and support mails: developers, support staff, writers. They have a picture on the clipboard or on disk, want it covered in a minute, and do not want it to leave the machine.

## Prior art

Run here, in containers, on screenshots of invented content made for this project:

| Tool | Used or read | Gets right | Gets wrong | We take |
|---|---|---|---|---|
| screenscrub 0.1.1 (Go, MIT) | Used. Built from source with tesseract 5.3, on two invented screenshots (a terminal with a token and an access key, a mail with an address and a bank account). `scan` flagged 5 places in the terminal (2 access keys, 1 token, 2 high entropy) and 2 in the mail, both as "high entropy" | Secrets in whole directories, writes new pictures, has a `verify` step that reads again | Command line, needs tesseract installed. No mail addresses, names, bank accounts or phone numbers as kinds | Reading again as a check, in the page |
| Presidio image redactor 0.0.62 (Python, MIT) | Installed in a container with spaCy and tesseract. It did not run: the interpreter stopped with "Illegal instruction" on the arm64 virtual machine of this Mac. Not retried | Names through language models | A library for developers. No page | Nothing |
| macshot 4.4 (Swift, GPL-3.0) | Read, not tried: it needs macOS | Finds personal data while the picture is taken | macOS only. The GPL is no problem for reading about it, but no code is copied | The idea that finding belongs to the tool |
| ShotShield 0.11 | Read, not tried. All rights reserved: reading the source is all that is allowed | The widest list of kinds, checks by checksum, two readers | May not be used. Aimed at Romania | Nothing, by license |
| safe-capture, Privacy Redactor and others in the browser | Read, not tried | Nothing to install | Boxes by hand, or only lines with an address or phone number | Nothing |
| nookshot of this organisation (Swift, macOS) | Read its brief | A solid cover that is painted into the pixels, no blur that can be undone. A hand tool in the editor | Does not read text: "recognising text" is one of its non goals | The rule that covered means gone. This page is not a second editor: it finds and covers, and nookshot draws and marks up |

The two things that are never done well: finding on any system, and saying how much is found.

## What makes this one worth using

1. A page on any system proposes the boxes by itself, and reads the saved file again as a check. The page names what it found and what it is not sure of, and never says that everything was found.
2. How much it finds and misses is measured on made screenshots of two sets and published in the README, with the number of misses. A test fails when a number goes down.
3. Covered means gone: one flat colour in the saved pixels, never blur, never a layer above, and a file with only the chunks that a picture needs.

## Stack

`web`, following [stack.md](https://github.com/umpty/handbook/blob/main/stack.md) step 1: a file that is picked, a canvas and WebAssembly are enough. tesseract.js 7.0.0 with tesseract.js-core 6.1.2 (Apache-2.0) reads the text, with English data from @tesseract.js-data/eng 1.0.0 (tessdata_best, integer model). Ruled out: a server (the picture would leave), a native shell (nobody should have to install it), blur and mosaic (they can be undone).

## Scope

The first version, one page:

1. A picture comes in by pick, paste or drop: PNG, JPEG, WebP, GIF, BMP, AVIF and the others that the browser decodes, turned as its orientation says.
2. It is read in the browser. Boxes are proposed for mail addresses, tokens, card numbers, IBANs, phone numbers, home paths and user prompts, and names (after labels, from mail addresses, from a list that the person types, and "everywhere" for one word).
3. A list beside the picture says kind and place, never the text. Boxes are switched, drawn, moved, resized and removed with the pointer or the keyboard alone. Everything can be undone.
4. Words read with doubt, finds that failed their check (a card number with a wrong check digit) and places with text and no reading are shown under "Look at" and are not covered until the person says so.
5. Save as PNG or copy. The file is written new from the pixels and read again: structure, the pixels under every box, and what the reader still finds.

## Non goals

- Taking screenshots, faces, video, blur, pixelation. A server of any kind.
- Languages other than English in the first version. Handwriting, photographs of screens.
- Saying that a picture is safe. The page names what it did and did not look at.
- Keeping anything: no storage, no history, no account, no names kept between visits.

## Updates

A web page: the next deploy is the update. Nothing is stored in the browser, so nothing migrates. Until the first release the page says at the top that it is a trial version.

## Budgets

| Budget | Target | Measured by |
|---|---|---|
| Size of the site, compressed | 6.5 MB. The engine and one language are 5.8 MB of that, so `BUDGET` is raised from 100 to 6500 | `make lint` |
| Reading a 1x screenshot of 800 by 500 | under 10 s on the machine of the measurement, under 30 s on a slow laptop | `make test`, the Chromium run, stated in the README |
| A picture of 6000 by 4500 | read in strips, finished, memory stays below 2 GB in the browser | the end to end test |
| Largest picture | 100 megapixels, refused with its size above that | the end to end test |
| Requests to other origins | 0 | the end to end tests in the three browsers |

## Entry points

In [architecture.md](architecture.md#threats).

## Deviations

- **`BUDGET` is 6500 instead of 100.** The reading engine and its language are 5.8 MB compressed. There is no smaller engine that is good enough.
- **`COVERAGE` is 80 instead of 90.** The reading itself (`src/read.ts`) and `src/main.ts` run only against the real engine, in the end to end tests of three browsers. Unit tests use a reader that is made for them.
- **The page writes PNG through the browser and then cuts the file down** to its header, data and end, instead of its own compressor: Firefox logs a warning for every use of `CompressionStream`, which fails the rule of the template that a page logs nothing.

## Done

- The README states, for two sets of 25 invented screenshots, how many secrets of each kind were found and how many were missed, and the test fails when one of those numbers gets worse.
- The pixels under every box have one colour in the saved file, and the file has only IHDR, IDAT and IEND with no byte after the end. Tested in three browsers.
- Boxes are in the right place at 1x, 2x and 3x and for the eight orientations of a photo.
- The page asks for nothing from another origin, also not from the worker, in Chromium, Firefox and WebKit.
- Everything can be done with the keyboard, and the page passes axe in light and dark.
