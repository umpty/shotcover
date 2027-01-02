import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from './site.ts';

const script = resolve('.github/release-ready.sh');
const clean: Record<string, string> = {
  'README.md': '# shotcover\n\nCovers things.\n',
  'index.html': '<p>Reading done</p>\n',
  '404.html': '<h2>Not found</h2>\n',
  'docs/brief.md': 'A brief.\n',
  'src/page.css': '.bar {\n  display: flex;\n}\n',
};

function project(files: Record<string, string>): string {
  const directory = mkdtempSync(join(tmpdir(), 'release-'));
  for (const folder of ['docs', 'src']) {
    mkdirSync(join(directory, folder));
  }
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(directory, name), text);
  }
  return directory;
}

function run(files: Record<string, string>, env: Record<string, string>) {
  const directory = project(files);
  try {
    return spawnSync('bash', [script, directory], {
      encoding: 'utf8',
      env: { PATH: process.env['PATH'] ?? '', ...env },
    });
  } finally {
    rmSync(directory, { recursive: true });
  }
}

function event(value: unknown): Record<string, string> {
  const path = join(mkdtempSync(join(tmpdir(), 'event-')), 'event.json');
  writeFileSync(path, JSON.stringify(value));
  return { GITHUB_EVENT_PATH: path };
}

const releases: [string, () => Record<string, string>][] = [
  ['a release tag', () => ({ GITHUB_REF_TYPE: 'tag' })],
  ['a release branch', () => ({ GITHUB_HEAD_REF: 'release-v0.1.0' })],
  ['a release pull request', () => event({ pull_request: { title: 'Release v0.1.0' } })],
  ['a release commit', () => event({ head_commit: { message: 'Release v0.1.0 (#9)' } })],
];

const lines: [string, string][] = [
  ['README.md', 'Not released yet.\n'],
  ['index.html', '<p class="trial">Trial version. Do not rely on it.</p>\n'],
  ['404.html', '<p class="trial">x</p>\n'],
  ['docs/brief.md', 'Until the first release the page says that it is a trial version.\n'],
  ['src/page.css', '.trial {\n  padding: 0;\n}\n'],
];

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== 'chromium', 'a script, run once');
});

for (const [kind, env] of releases) {
  for (const [file, text] of lines) {
    test(`${kind} is refused while ${file} still has such a line`, () => {
      const result = run({ ...clean, [file]: text }, env());
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(file);
    });
  }
  test(`${kind} passes when no such line is left`, () => {
    expect(run(clean, env()).status).toBe(0);
  });
}

test('without a release the lines may stay', () => {
  const dirty = { ...clean, ...Object.fromEntries(lines) };
  expect(run(dirty, {}).status).toBe(0);
  expect(run(dirty, event({ pull_request: { title: 'Repair a thing' } })).status).toBe(0);
});

test('a file that is missing fails a release instead of passing it', () => {
  const { 'index.html': _gone, ...rest } = clean;
  expect(run(rest, { GITHUB_REF_TYPE: 'tag' }).status).not.toBe(0);
});

test('the check is part of the lint of a pull request and of the build of a release', () => {
  for (const target of ['lint', 'build']) {
    const plan = execFileSync(
      process.env['MAKE'] ?? 'make',
      ['--dry-run', '--always-make', target],
      {
        encoding: 'utf8',
      },
    );
    expect(plan).toContain('release-ready.sh');
  }
});
