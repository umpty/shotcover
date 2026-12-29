import { createServer, type Server } from 'node:http';
import { expect, test, watch } from './site.ts';

async function elsewhere(): Promise<{ server: Server; seen: string[]; address: string }> {
  const seen: string[] = [];
  const server = createServer((request, response) => {
    seen.push(request.url ?? '');
    response.writeHead(200, {
      'access-control-allow-origin': '*',
      'content-type': 'text/javascript',
    });
    response.end('');
  });
  await new Promise<void>((done) => {
    server.listen(0, '127.0.0.1', done);
  });
  const port = (() => {
    const address = server.address();
    return address === null || typeof address === 'string' ? 0 : address.port;
  })();
  return { server, seen, address: `http://127.0.0.1:${port}/` };
}

test('a whole visit asks only the page itself, the engine files included', async ({
  page,
  context,
  origin,
}) => {
  test.setTimeout(150_000);
  const asked: string[] = [];
  context.on('request', (request) => asked.push(request.url()));
  await page.goto('');
  await page.setInputFiles('#file', 'test/corpus/tuning/02-mail-light-1x.png');
  await expect(page.locator('#status')).toHaveText('Read', { timeout: 100_000 });
  await Promise.all([page.waitForEvent('download'), page.locator('#save').click()]);
  await expect(page.locator('#reread')).not.toHaveText('Reading the file', { timeout: 100_000 });
  expect(asked.filter((url) => !url.startsWith(`${origin}/`))).toEqual([]);
  const engine = asked
    .filter((url) => url.includes('/engine/'))
    .map((url) => url.slice(url.lastIndexOf('/') + 1));
  expect(new Set(engine)).toEqual(
    new Set(['worker.js', 'tesseract-core-simd-lstm.wasm.js', 'eng.traineddata.gz']),
  );
});

test('the check notices a request to another origin, from the page and from a worker', async ({
  browser,
  origin,
}) => {
  const other = await elsewhere();
  const context = await browser.newContext();
  const problems: string[] = [];
  await watch(context, origin, problems);
  const page = await context.newPage();
  await page.goto('about:blank');
  await page.evaluate(async (address) => {
    await fetch(address).catch(() => undefined);
    const worker = new Worker(
      URL.createObjectURL(new Blob([`fetch(${JSON.stringify(address)}).catch(() => 0)`])),
    );
    await new Promise((done) => setTimeout(done, 500));
    worker.terminate();
  }, other.address);
  await page.waitForTimeout(500);
  expect(problems.length).toBeGreaterThanOrEqual(2);
  expect(problems.every((problem) => problem.includes(other.address))).toBe(true);
  expect(other.seen).toEqual([]);
  await context.close();
  other.server.close();
});

test('the policy of the page refuses another origin even when nothing watches', async ({
  browser,
  origin,
}) => {
  const other = await elsewhere();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${origin}/shotcover/`);
  const outcome = await page.evaluate(async (address) => {
    const violations: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) =>
      violations.push(event.violatedDirective),
    );
    const fetched = await fetch(address).then(
      () => 'allowed',
      () => 'refused',
    );
    let worker = 'allowed';
    try {
      new Worker(address);
    } catch {
      worker = 'refused';
    }
    await new Promise((done) => setTimeout(done, 300));
    return { fetched, worker, violations };
  }, other.address);
  expect(outcome.fetched).toBe('refused');
  expect(outcome.violations.some((name) => name.startsWith('connect-src'))).toBe(true);
  expect(other.seen).toEqual([]);
  await context.close();
  other.server.close();
});
