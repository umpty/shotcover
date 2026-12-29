import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

type Kind = 'mail' | 'token' | 'card' | 'iban' | 'phone' | 'home' | 'name';
type Secret = { kind: string; boxes: { x: number; y: number; w: number; h: number }[] };

let state = Number(process.argv[3] ?? 20261229);
function random(): number {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2 ** 32;
}
function pick<T>(list: readonly T[]): T {
  const item = list[Math.floor(random() * list.length)];
  if (item === undefined) {
    throw new Error('empty list');
  }
  return item;
}
function chars(set: string, length: number): string {
  return Array.from({ length }, () => pick([...set])).join('');
}

const first = [
  'Marlou',
  'Ruud',
  'Tamsin',
  'Okke',
  'Linnea',
  'Joost',
  'Ilse',
  'Bram',
  'Noor',
  'Daan',
  'Femke',
  'Sander',
];
const last = [
  'Veenstra',
  'de Wit',
  'Hartog',
  'Kersten',
  'Brandsma',
  'Oosterhof',
  'Tiemens',
  'van Rijn',
  'Sluiter',
  'Jacobi',
];
const domains = ['voorbeeld.test', 'proefbedrijf.test', 'monster.example', 'kantoor.example.org'];
const alnum = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function person() {
  const given = pick(first);
  const family = pick(last);
  const domain = pick(domains);
  const local = `${given}.${family}`.toLowerCase().replaceAll(' ', '');
  return {
    given,
    family,
    full: `${given} ${family}`,
    mail: `${local}@${domain}`,
    user: given.toLowerCase(),
  };
}

function token(): string {
  return pick([
    () => `ghp_${chars(alnum, 36)}`,
    () => `AKIA${chars('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', 16)}`,
    () => `sk_live_${chars(alnum, 24)}`,
    () => `xoxb-${chars('0123456789', 11)}-${chars('0123456789', 12)}-${chars(alnum, 24)}`,
    () => `glpat-${chars(`${alnum}-_`, 20)}`,
    () => `npm_${chars('abcdefghijklmnopqrstuvwxyz0123456789', 36)}`,
    () => `eyJ${chars(alnum, 24)}.eyJ${chars(alnum, 40)}.${chars(`${alnum}-_`, 43)}`,
  ])();
}

function luhn(prefix: string, length: number): string {
  const body = prefix + chars('0123456789', length - prefix.length - 1);
  let sum = 0;
  [...body].reverse().forEach((digit, at) => {
    let value = Number(digit);
    if (at % 2 === 0) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
  });
  return body + String((10 - (sum % 10)) % 10);
}

function iban(): string {
  const bban = `TEST0${chars('0123456789', 9)}`;
  const moved = `${bban}NL00`.replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of moved) remainder = (remainder * 10 + Number(digit)) % 97;
  const check = String(98 - remainder).padStart(2, '0');
  const plain = `NL${check}${bban}`;
  return plain.replace(/(.{4})/g, '$1 ').trim();
}

function phone(): string {
  return pick([
    () => `+44 7700 900${chars('0123456789', 3)}`,
    () => `+1 202 555 01${chars('0123456789', 2)}`,
    () => `+44 20 7946 0${chars('0123456789', 3)}`,
  ])();
}

const mark = (kind: Kind, text: string): string =>
  `<i data-kind="${kind}">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</i>`;

type Page = { name: string; dark: boolean; font: string; size: number; html: string };

function terminal(dark: boolean): Page {
  const one = person();
  const two = person();
  const size = pick([13, 14, 15]);
  const html = `<div class="win"><pre>
${mark('home', `${one.user}@laptop`)}:~/work$ env | grep -i token
GITHUB_TOKEN=${mark('token', token())}
AWS_ACCESS_KEY_ID=${mark('token', token())}
${mark('home', `${one.user}@laptop`)}:~/work$ git log -2
commit 4f1c2b7e90d3a1b8c5e6f70912ab34cd56ef7890
Author: ${mark('name', one.full)} &lt;${mark('mail', one.mail)}&gt;
Date:   Tue Dec 15 09:41:12 2026

    Fix the retry in the uploader

commit 98d7a6b5c4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9
Author: ${mark('name', two.full)} &lt;${mark('mail', two.mail)}&gt;
${mark('home', `/Users/${one.user}/work/uploader`)} ok
</pre></div>`;
  return { name: 'terminal', dark, font: 'monospace', size, html };
}

function mail(dark: boolean): Page {
  const one = person();
  const two = person();
  const html = `<div class="win mailview"><h2>Re: invoice for december</h2>
<p>From: ${mark('name', one.full)} &lt;${mark('mail', one.mail)}&gt;</p>
<p>To: ${mark('name', two.full)} &lt;${mark('mail', two.mail)}&gt;</p>
<hr>
<p>Hi ${mark('name', two.given)},</p>
<p>Please send the invoice to the account ${mark('iban', iban())} before Friday.</p>
<p>You can reach me on ${mark('phone', phone())} or at ${mark('mail', person().mail)}.</p>
<p>Regards,<br>${mark('name', one.full)}</p></div>`;
  return { name: 'mail', dark, font: 'sans-serif', size: pick([14, 15, 16]), html };
}

function chat(dark: boolean): Page {
  const one = person();
  const two = person();
  const html = `<div class="win chat">
<p><b>${mark('name', one.given)}</b> 10:02<br>Can you try with this key? ${mark('token', token())}</p>
<p><b>${mark('name', two.given)}</b> 10:03<br>Thanks ${mark('name', one.given)}, I wrote to ${mark('mail', one.mail)} as well</p>
<p><b>${mark('name', one.given)}</b> 10:04<br>Call me: ${mark('phone', phone())}</p>
<p><b>${mark('name', two.given)}</b> 10:05<br>Will do</p></div>`;
  return { name: 'chat', dark, font: 'sans-serif', size: pick([13, 14, 15]), html };
}

function headers(dark: boolean): Page {
  const one = person();
  const html = `<div class="win"><pre>
GET /v2/orders HTTP/1.1
Host: api.voorbeeld.test
Authorization: Bearer ${mark('token', token())}
X-Api-Key: ${mark('token', token())}
Accept: application/json
Referer: https://app.voorbeeld.test/${mark('home', `home/${one.user}/exports`)}
X-Requested-By: ${mark('mail', one.mail)}
</pre></div>`;
  return { name: 'headers', dark, font: 'monospace', size: pick([12, 13, 14]), html };
}

function env(dark: boolean): Page {
  const one = person();
  const html = `<div class="win"><pre>
# production
DATABASE_URL=postgres://app:${mark('token', `${chars(alnum, 20)}`)}@db.voorbeeld.test/shop
STRIPE_SECRET=${mark('token', token())}
SENDER=${mark('mail', one.mail)}
OWNER=${mark('name', one.full)}
LOG_LEVEL=info
</pre></div>`;
  return { name: 'env', dark, font: 'monospace', size: pick([13, 14]), html };
}

function bank(dark: boolean): Page {
  const one = person();
  const html = `<div class="win mailview"><h2>Payment</h2>
<p>Account holder: ${mark('name', one.full)}</p>
<p>IBAN: ${mark('iban', iban())}</p>
<p>Card: ${mark(
    'card',
    luhn('400000', 16)
      .replace(/(.{4})/g, '$1 ')
      .trim(),
  )} expires 04/29</p>
<p>Contact: ${mark('phone', phone())}</p>
<p>Receipt to ${mark('mail', one.mail)}</p></div>`;
  return { name: 'bank', dark, font: 'sans-serif', size: pick([14, 15, 16]), html };
}

const css = (page: Page) => `
body{margin:0;padding:18px;width:760px;background:${page.dark ? '#16181d' : '#eef0f3'};font:${page.size}px/1.5 ${page.font};color:${page.dark ? '#d9dde4' : '#1d2127'}}
.win{background:${page.dark ? '#1f2229' : '#fff'};padding:16px 20px;border-radius:8px}
pre{margin:0;font:inherit;white-space:pre-wrap;word-break:break-all}
h2{margin:0 0 8px;font-size:1.2em}p{margin:6px 0}hr{border:0;border-top:1px solid #8885}
i{font-style:normal}.chat p{margin:10px 0}.chat b{margin-right:8px}`;

const makers = [terminal, mail, chat, headers, env, bank];
const dir = join(process.argv[2] ?? 'test/corpus/images');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
const truth: Record<string, Secret[]> = {};
let index = 0;
for (const scale of [1, 2, 3]) {
  for (const make of makers) {
    for (const dark of [false, true]) {
      if (scale === 3 && (dark || make === env || make === chat)) continue;
      if (scale === 2 && dark && make !== terminal && make !== mail && make !== chat) continue;
      const page = make(dark);
      const tab = await browser.newPage({
        deviceScaleFactor: scale,
        viewport: { width: 800, height: 500 },
      });
      await tab.setContent(`<style>${css(page)}</style>${page.html}`);
      const jpeg = index % 5 === 3;
      const file = `${String(index).padStart(2, '0')}-${page.name}-${dark ? 'dark' : 'light'}-${scale}x.${jpeg ? 'jpg' : 'png'}`;
      const found: Secret[] = await tab.evaluate((factor) => {
        const found: { kind: string; boxes: { x: number; y: number; w: number; h: number }[] }[] =
          [];
        for (const element of document.querySelectorAll('i[data-kind]')) {
          const boxes = [...element.getClientRects()].map((rect) => ({
            x: Math.round(rect.x * factor),
            y: Math.round(rect.y * factor),
            w: Math.round(rect.width * factor),
            h: Math.round(rect.height * factor),
          }));
          found.push({ kind: element.getAttribute('data-kind') ?? '', boxes });
        }
        return found;
      }, scale);
      const height = await tab.evaluate(() =>
        Math.ceil(document.body.getBoundingClientRect().height + 36),
      );
      await tab.screenshot({
        path: join(dir, file),
        clip: { x: 0, y: 0, width: 800, height: Math.min(height, 500) },
        ...(jpeg ? { type: 'jpeg', quality: 70 } : {}),
      });
      truth[file] = found;
      await tab.close();
      index++;
    }
  }
}
await browser.close();
writeFileSync(join(dir, 'truth.json'), `${JSON.stringify(truth, null, 1)}\n`);
