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

## The two sets of screenshots

`test/corpus/tuning` and `test/corpus/holdout` hold 25 invented screenshots each and `truth.json`, which says kind and place of every secret and never the text. They are made by `test/corpus/generate.ts` in the Playwright container, so the fonts are the same every time:

```sh
docker run --rm --cpus 1 --memory 2g -v "$PWD/test/corpus:/src:ro" -v "$PWD/test/corpus/holdout:/out" \
  mcr.microsoft.com/playwright:v1.66.1-noble sh -c 'mkdir -p /t && cd /t && echo "{\"type\":\"module\"}" > package.json && npm i @playwright/test@1.66.1 && cp /src/generate.ts . && node generate.ts /out 77031'
```

The seed is the last argument: 20261229 for the tuning set, 77031 for the holdout set. Rules may be tuned on the first and are only measured on the second. `test/e2e/recall.spec.ts` loads each picture in the page, saves it, and counts the secrets whose middle strip is painted in the saved file. It fails below `test/corpus/floor.json`. Raise a floor when the numbers go up, never lower it to make a change pass. The numbers in the README come from this test, run in the container.

The names, mail addresses, numbers and tokens in the sets are made up from lists and a random generator in the script, with reserved ranges for phone numbers and a bank code that does not exist. The tokens have the look of real ones and are not.
