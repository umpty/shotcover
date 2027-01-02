# Contributing

This project follows the [umpty handbook](https://github.com/umpty/handbook). Read `process.md` there before the first change.

```sh
make check
```

runs the lint, tests and audit of CI. `make fmt` formats, `make dev` serves the site and reloads it on every change. A change is ready when `make check` passes.

## Requirements

- Node 26
- make and jq
- `make setup` installs the rest, with Chromium, Firefox and WebKit in the cache of Playwright. On Linux the browsers also need system libraries: `sudo npx playwright install-deps`

## Deviations from the template

- `BUDGET` is 6500 kilobytes in `project.mk`, not 100. The reading engine, its WebAssembly and its English data are 5.8 MB compressed, and there is no smaller engine that reads screenshots well enough.
- `COVERAGE` is 80, not 90. `src/read.ts` and `src/main.ts` only run against the real engine, which the unit tests do not load: the end to end tests in three browsers cover them. Everything else is covered by unit tests with a fake reader, and the real engine is used in `test/e2e`.

## The three sets of screenshots

`test/corpus/tuning`, `test/corpus/holdout` and `test/corpus/mixed` hold invented screenshots and `truth.json`, which says kind and place of every secret and never the text.

- `tuning` and `holdout` are made by `test/corpus/generate.ts` in the Playwright container, so the fonts are the same every time. The seed is the last argument: 20261229 for `tuning`, 77031 for `holdout`.
- `mixed` holds many kinds of page: settings, invoices in four languages, chats, calendars, a spreadsheet, a phone, small grey text. `test/corpus/mixed/generate.mjs` makes it and is left as it is, outside biome.

```sh
docker run --rm --cpus 1 --memory 2g -v "$PWD/test/corpus:/src:ro" -v "$PWD/test/corpus/holdout:/out" \
  mcr.microsoft.com/playwright:v1.66.1-noble sh -c 'mkdir -p /t && cd /t && echo "{\"type\":\"module\"}" > package.json && npm i @playwright/test@1.66.1 && cp /src/generate.ts . && node generate.ts /out 77031'
```

`test/e2e/recall.spec.ts` loads each picture in the page, saves it, and counts a secret as fully covered when not one pixel of its ink is left in the saved file. It fails below `test/corpus/floor.json`. Raise a floor when the numbers go up, never lower it to make a change pass.

The names, mail addresses, numbers and tokens in the sets are made up from lists and a random generator in the scripts, with reserved ranges for phone numbers and a bank code that does not exist. The tokens have the look of real ones and are not.

## Release

Until the first release the page and the README say what state they are in. The release pull request takes those lines and their style out. `.github/release-ready.sh`, which `project.mk` puts into `make lint` and `make build`, refuses a release while one is left.
