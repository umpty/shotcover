import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const out = process.argv[2] ?? 'test/corpus/review';
mkdirSync(out, { recursive: true });
let s = 424242;
const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32;
const ch = (set, n) =>
  Array.from({ length: n }, () => set[Math.floor(rnd() * set.length)]).join('');
const AN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const m = (k, t) => `<i data-k="${k}">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</i>`;
const N = (t) => m('name', t),
  M = (t) => m('mail', t),
  T = (t) => m('token', t),
  P = (t) => m('phone', t),
  H = (t) => m('home', t),
  I = (t) => m('iban', t),
  C = (t) => m('card', t),
  O = (t) => m('other', t);
const luhn = (p, n) => {
  let b = p + ch('0123456789', n - p.length - 1),
    q = 0;
  [...b].reverse().forEach((d, i) => {
    let v = +d;
    if (i % 2 === 0) {
      v *= 2;
      if (v > 9) v -= 9;
    }
    q += v;
  });
  return b + ((10 - (q % 10)) % 10);
};
const iban = (cc, b) => {
  let r = 0;
  for (const d of (b + cc + '00').replace(/[A-Z]/g, (l) => String(l.charCodeAt(0) - 55)))
    r = (r * 10 + +d) % 97;
  return (cc + String(98 - r).padStart(2, '0') + b).replace(/(.{4})/g, '$1 ').trim();
};
const g4 = (x) => x.replace(/(.{4})/g, '$1 ').trim();
const sans = 'font-family:"Liberation Sans",Arial,sans-serif',
  mono = 'font-family:"DejaVu Sans Mono","Liberation Mono",monospace',
  serif = 'font-family:"Liberation Serif",serif';
const L = 'background:#fff;color:#1d1f23',
  D = 'background:#16181d;color:#d6d9de';
const S = [];
const add = (name, w, dpr, style, html, jpg) => S.push({ name, w, dpr, style, html, jpg });
add(
  '01-term-env-dark',
  860,
  1,
  `${D};${mono};font-size:13px`,
  `<pre>${H('sanne@buildbox')}:~/api$ cat .env.local
NODE_ENV=production
DATABASE_URL=postgres://api:${T('Vr9tQ2mzK4')}@10.20.0.14:5432/shop
STRIPE_SECRET_KEY=${T('sk_live_' + ch(AN, 24))}
SENDGRID_API_KEY=${T('SG.' + ch(AN, 22) + '.' + ch(AN, 43))}
SESSION_SECRET=${T(ch('0123456789abcdef', 32))}
ADMIN_PASSWORD=${T('zomer2026')}
SMTP_FROM=${M('orders@nordlicht.example')}
${H('sanne@buildbox')}:~/api$ </pre>`,
);
add(
  '02-term-git-light',
  900,
  1,
  `${L};${mono};font-size:14px`,
  `<pre>$ git log --format=full -2
commit 3ac91e77f0b21d4c8e5a6b90d1f2e3a4b5c6d7e8
Author: ${N('Priya Raman')} &lt;${M('praman@fjordpay.example')}&gt;
Commit: ${N('Gustavo Lindqvist')} &lt;${M('g.lindqvist@fjordpay.example')}&gt;

    Retry on 503, reported by ${N('Oluwaseun Adeyemi')}

$ git remote -v
origin  https://${N('praman')}:${T('ghp_' + ch(AN, 36))}@github.com/fjordpay/api (fetch)
$ pwd
${H('/home/praman')}/src/api</pre>`,
);
add(
  '03-term-ls-dark2x',
  720,
  2,
  `background:#002b36;color:#93a1a1;${mono};font-size:12px`,
  `<pre>${H('kwame@mbp')} ~ % ls -la /srv/share
drwxr-xr-x  5 ${N('kwame')}  staff   160 Dec  2 10:11 .
-rw-r--r--  1 ${N('kwame')}  staff  1204 Dec  2 10:11 notes.txt
-rw-------  1 ${N('annika')} staff   411 Nov 30 17:45 id_ed25519
${H('kwame@mbp')} ~ % curl -H "Authorization: Bearer ${T('eyJ' + ch(AN, 20) + '.eyJ' + ch(AN, 38) + '.' + ch(AN, 43))}" https://api.fjordpay.example/v1/me
{"id":88213,"email":"${M('kwame.boateng@fjordpay.example')}","name":"${N('Kwame Boateng')}","phone":"${P('+233 24 555 0178')}"}</pre>`,
);
add(
  '04-mail-3pane-light',
  1280,
  1,
  `${L};${sans};font-size:13px`,
  `<div style="display:grid;grid-template-columns:150px 330px 1fr;gap:14px"><div style="background:#eef1f6;padding:10px"><b>${N('Hanneke Vos')}</b><br><small>${M('hanneke.vos@bakkerijzon.example')}</small><p>Inbox 12<p>Sent<p>Drafts</div><div>
<p><b>${N('Tobias Engel')}</b> <span style="float:right;color:#888">09:12</span><br>Re: Offerte december<br><span style="color:#888">Thanks, I will call ${N('Mireille')} about it</span>
<p><b>${N('Mireille Dupont')}</b> <span style="float:right;color:#888">08:55</span><br>Planning week 3<br><span style="color:#888">The keys are with the neighbour</span>
<p><b>Drukwerk B.V.</b> <span style="float:right;color:#888">ma</span><br>Factuur 2026-1181</div><div><h2>Re: Offerte december</h2><p><b>${N('Tobias Engel')}</b> &lt;${M('tobias@engel-tischlerei.example')}&gt;<br>To: ${N('Hanneke Vos')}<p>Hi ${N('Hanneke')},<p>Please send it to my private address, ${M('tobi_engel77@mailbox.example')}, or call ${P('+49 151 5550 1234')}.<p>Kind regards,<br>${N('Tobias Engel')}<br><span style="color:#777">Engel Tischlerei, ${O('Lindenweg 14, 50667 Köln')}</span></div></div>`,
);
add(
  '05-mail-dark',
  820,
  1,
  `background:#202124;color:#e8eaed;${sans};font-size:14px`,
  `<h2>Your parcel is waiting</h2><p><b>PostPunkt</b> <span style="color:#9aa0a6">noreply@postpunkt.example</span><br><span style="color:#9aa0a6">to ${M('esra.yildiz@webmail.example')}</span><p>Dear ${N('Esra Yildiz')},<p>Your parcel ${O('3SPKT88120374')} is at the desk. Show this mail and your ID.<p>Delivery address: ${O('Kerkstraat 212, 1017 GV Amsterdam')}<p>Questions? Call ${P('020 555 0142')}.`,
);
add(
  '06-settings-keys-light',
  960,
  1,
  `${L};${sans};font-size:14px`,
  `<h2>API keys</h2><table cellpadding=9 style="border-collapse:collapse;width:100%"><tr style="color:#667"><td>NAME<td>SECRET KEY<td>CREATED BY<td>LAST USED</tr><tr><td>Production<td style="${mono};font-size:12px">${T('sk-proj-' + ch(AN, 40))}<td>${N('Ingrid Solheim')}<td>Dec 12, 2026<tr><td>Staging<td style="${mono};font-size:12px">${T('sk-proj-' + ch(AN, 40))}<td>${N('Rafael Ortega')}<td>Never</table><h3>Webhook</h3><p>Signing secret<br><span style="${mono};border:1px solid #ccc;padding:6px;display:inline-block">${T('whsec_' + ch(AN, 32))}</span><p>Client secret<br><span style="${mono};border:1px solid #ccc;padding:6px;display:inline-block">${T(ch('0123456789abcdef', 40))}</span>`,
);
add(
  '07-settings-profile-dark',
  700,
  2,
  `background:#0d1117;color:#e6edf3;${sans};font-size:14px`,
  `<h2>Account</h2><p style="color:#8b949e">Full name<br><span style="color:#e6edf3;border:1px solid #30363d;padding:6px 10px;display:inline-block;width:300px">${N('Thandiwe Mokoena')}</span><p style="color:#8b949e">Email<br><span style="color:#e6edf3;border:1px solid #30363d;padding:6px 10px;display:inline-block;width:300px">${M('thandi@mokoena.example')}</span><p style="color:#8b949e">Mobile<br><span style="color:#e6edf3;border:1px solid #30363d;padding:6px 10px;display:inline-block;width:300px">${P('+27 82 555 0199')}</span><p style="color:#8b949e">Recovery code<br><span style="color:#e6edf3;border:1px solid #30363d;padding:6px 10px;display:inline-block;width:300px;${mono}">${T('k7fq-92mx-tt4b-z0pe')}</span>`,
);
add(
  '08-invoice-nl',
  800,
  1,
  `${L};${sans};font-size:13px`,
  `<h1>Factuur</h1><table width=100%><tr><td>Aan:<br>${N('Mevrouw C. Brouwer')}<br>${O('Prinsengracht 881')}<br>${O('1017 KB Amsterdam')}<td>Factuurnummer 2026-0412<br>Datum 14-12-2026<br>Klantnummer ${O('884120')}</table><p>Omschrijving&nbsp;&nbsp;Schilderwerk trap, 3 dagen<p>Totaal € 1.452,00<p>Gelieve over te maken op ${I(iban('NL', 'TEST0' + ch('0123456789', 9)))} t.n.v. ${N('Schildersbedrijf Joris Kuiper')}<br>Telefoon ${P('06 5550 1427')} &nbsp; ${M('joris@kuiperschildert.example')}`,
);
add(
  '09-invoice-en-2x',
  760,
  2,
  `${L};${serif};font-size:15px`,
  `<h1>INVOICE</h1><p>Bill to<br><b>${N('Eleanor Whitcombe')}</b><br>${O('48 Harrow Lane, Leeds LS1 4AB')}<br>${M('e.whitcombe@harrowlane.example')}<p>Invoice no. 20418 &nbsp; Due 3 January 2027<p>Consulting, 12 hours &nbsp; £1,140.00<p>Pay by transfer to ${N('Marcus Adebayo')}<br>IBAN ${I(iban('GB', 'TEST' + ch('0123456789', 14)))}<br>or by phone, ${P('+44 7700 900461')}`,
);
add(
  '10-chat-work-light',
  900,
  1,
  `${L};${sans};font-size:14px`,
  `<h3># ops</h3><p><b>${N('Dmitri')}</b> <small style="color:#888">10:02</small><br>who can log in to the shop? password is ${T('Winter!Shop44')}<p><b>${N('Aisha Rahman')}</b> <small style="color:#888">10:03</small><br>${N('@dmitri')} do not post that here, ask ${N('Lucas Meyer')}<p><b>${N('Lucas Meyer')}</b> <small style="color:#888">10:05</small><br>here is the new key ${T('AKIA' + ch('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', 16))} and mail ${M('lucas.meyer@fjordpay.example')}`,
);
add(
  '11-chat-phone-dark3x',
  390,
  3,
  `background:#0b141a;color:#e9edef;${sans};font-size:16px`,
  `<h3>${N('Mum')} <small style="color:#8696a0">online</small></h3><p style="background:#202c33;padding:10px;border-radius:10px;width:75%">Can you call ${N('Aunt Beatriz')}? Her number is ${P('+351 912 555 014')}<p style="background:#005c4b;padding:10px;border-radius:10px;width:75%;margin-left:15%">Sure. What was the wifi code again?<p style="background:#202c33;padding:10px;border-radius:10px;width:75%">${T('Sardinha-2219')}<br>and the door is ${O('4471')}<p style="background:#005c4b;padding:10px;border-radius:10px;width:75%;margin-left:15%">Thanks, love ${N('Nuno')}`,
);
const row = (i, a, b, c, d) =>
  `<tr><td style="background:#f1f3f4;color:#666">${i}<td>${a}<td>${b}<td>${c}<td>${d}</tr>`;
const sheetRows = [
  ['Bjorn Halvorsen', 'bjorn.h@skifabrik.example', '+47 412 55 018'],
  ['Chiara Lombardi', 'chiara@lombardi.example', '+39 347 555 0121'],
  ['Wei Zhang', 'wzhang@orchidlabs.example', '+1 415 555 0133'],
  ['Fatou Diallo', 'fatou.diallo@baobab.example', '+221 77 555 01 44'],
  ["Sinead O'Connor", 'sinead.oconnor@liffey.example', '+353 85 555 0155'],
];
add(
  '12-sheet-light',
  940,
  1,
  `${L};${sans};font-size:12px`,
  `<style>td{border:1px solid #d0d3d6;padding:4px 8px}</style><table style="border-collapse:collapse;width:100%">${row('', 'A', 'B', 'C', 'D')}${row(1, 'Name', 'Email', 'Phone', 'Salary')}${sheetRows.map((r, i) => row(i + 2, N(r[0]), M(r[1]), P(r[2]), O(String(41200 + i * 3150)))).join('')}</table>`,
);
add(
  '13-sheet-dark-small',
  900,
  1,
  `background:#1f1f1f;color:#ddd;${sans};font-size:11px`,
  `<style>td{border:1px solid #3c3c3c;padding:3px 7px}tr td:first-child{background:#2a2a2a!important}</style><table style="border-collapse:collapse;width:100%">${row(1, 'Klant', 'E-mail', 'IBAN', 'Bedrag')}${sheetRows
    .slice(0, 4)
    .map((r, i) =>
      row(
        i + 2,
        N(r[0]),
        M(r[1]),
        I(iban('NL', 'TEST0' + ch('0123456789', 9))),
        String(120 + i * 31) + ',50',
      ),
    )
    .join('')}</table>`,
);
add(
  '14-crm-card',
  1000,
  1,
  `background:#f5f6f8;color:#222;${sans};font-size:14px`,
  `<div style="background:#fff;padding:20px;border:1px solid #ddd"><h2>${N('Zeynep Arslan')}</h2><p style="color:#777">Customer since 2021, account manager ${N('Pieter Maas')}<table cellpadding=6><tr><td style="color:#777">Work<td>${P('(212) 555-0187')}<tr><td style="color:#777">Mobile<td>${P('917-555-0164')}<tr><td style="color:#777">Email<td><a>${M('zeynep.arslan@bosphorus.example')}</a><tr><td style="color:#777">Card on file<td>${C(g4(luhn('4', 16)))}<tr><td style="color:#777">Born<td>${O('14 March 1988')}</table></div>`,
);
add(
  '15-issue-light2x',
  860,
  2,
  `${L};${sans};font-size:14px`,
  `<h2>Login fails after update #4821</h2><p><b>${N('mvandijk')}</b> opened this issue 3 days ago<hr><p>When I sign in as ${M('m.vandijk@polder.example')} I get a 500. Log:<pre style="background:#f6f8fa;padding:10px;font-size:12px">File "${H('/Users/mvandijk')}/shop/auth.py", line 88
KeyError: 'session'
x-api-key: ${T(ch('abcdefghijklmnopqrstuvwxyz0123456789', 32))}</pre><p>cc ${N('@jorrit-b')} &nbsp; Assignees: ${N('Jorrit Bakker')}`,
);
add(
  '16-devtools-dark',
  900,
  1,
  `background:#282828;color:#e3e3e3;${mono};font-size:11px`,
  `<pre>Request URL: https://api.nordlicht.example/v2/orders?access_token=${T(ch(AN, 40))}
Request Method: GET
Status Code: 200 OK
Authorization: Basic ${T(Buffer.from('admin:Geheim2026!').toString('base64'))}
Cookie: session=${T(ch(AN, 32))}; theme=dark
X-User-Email: ${M('floor@nordlicht.example')}
X-Forwarded-For: ${O('203.0.113.77')}</pre>`,
);
add(
  '17-browser-bar',
  1100,
  1,
  `background:#dee1e6;color:#222;${sans};font-size:13px`,
  `<div style="background:#fff;border-radius:16px;padding:7px 14px">https://app.fjordpay.example/reset?user=${M('nadia.k@fjordpay.example')}&amp;token=${T(ch(AN, 28))}</div><div style="background:#fff;padding:40px;margin-top:8px"><h2>Choose a new password</h2><p>Signed in as ${N('Nadia Kowalczyk')}</div>`,
);
add(
  '18-calendar',
  1000,
  1,
  `${L};${sans};font-size:12px`,
  `<h2>Tuesday 5 January</h2><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px"><div style="background:#1a73e8;color:#fff;padding:8px">09:00 Interview ${N('Samira Haddad')}</div><div style="background:#0b8043;color:#fff;padding:8px">10:30 Dentist, ${N('Dr. Petrov')}<br>${P('+31 20 555 0163')}</div><div style="background:#d50000;color:#fff;padding:8px">13:00 1:1 ${N('Callum')} / ${N('Yuki')}</div><div style="background:#f6bf26;color:#222;padding:8px">15:00 Zoom, passcode ${T('884 201')}</div><div style="background:#8e24aa;color:#fff;padding:8px">16:00 Review with ${M('hr@polder.example')}</div></div>`,
);
add(
  '19-phone-settings-3x',
  390,
  3,
  `background:#f2f2f7;color:#000;${sans};font-size:17px`,
  `<h2>Wi-Fi</h2><div style="background:#fff;padding:14px;border-radius:10px">Network &nbsp; <span style="color:#8a8a8e">${O('Familie Jansen 5G')}</span><p>Password &nbsp; <span style="color:#8a8a8e">${T('appeltaart88')}</span></div><h2>Apple Account</h2><div style="background:#fff;padding:14px;border-radius:10px"><b>${N('Willemijn Jansen')}</b><br><span style="color:#8a8a8e">${M('w.jansen@appelboom.example')}</span><p>${P('+31 6 5550 1188')}</div>`,
);
add(
  '20-mail-de',
  800,
  1,
  `${L};${sans};font-size:14px`,
  `<h2>Ihre Bestellung</h2><p>Von: ${N('Jürgen Müßig')} &lt;${M('juergen.muessig@holzwerk.example')}&gt;<br>An: ${N('Käthe Großmann')}<p>Sehr geehrte Frau ${N('Großmann')},<p>bitte überweisen Sie den Betrag auf ${I(iban('DE', '99999999' + ch('0123456789', 10)))}.<br>Rückfragen unter ${P('0221 5550147')}.<p>Mit freundlichen Grüßen<br>${N('Jürgen Müßig')}`,
);
add(
  '21-invoice-fr',
  800,
  1,
  `${L};${serif};font-size:15px`,
  `<h1>Facture</h1><p>Client : ${N('Hélène Béranger')}<br>${O('12 rue des Écluses, 69002 Lyon')}<br>Courriel : ${M('helene.beranger@atelier.example')}<br>Tél. : ${P('04 72 55 01 38')}<p>Montant dû : 318,40 €<p>Carte : ${C(g4(luhn('5', 16)))}<br>Mot de passe du portail : ${T('Lumiere-1973')}`,
);
add(
  '22-chat-es-dark',
  760,
  1,
  `background:#313338;color:#dbdee1;${sans};font-size:15px`,
  `<p><b style="color:#f47fff">${N('Iñaki')}</b> <small style="color:#949ba4">hoy a las 11:20</small><br>Hola ${N('Lucía')}, ¿me pasas el correo de ${N('Sebastián Ibáñez')}?<p><b style="color:#5df">${N('Lucía')}</b> <small style="color:#949ba4">hoy a las 11:21</small><br>${M('sebas.ibanez@olivar.example')} y su móvil ${P('+34 655 550 172')}`,
);
add(
  '23-log-dense-dark',
  1400,
  1,
  `background:#111217;color:#ccccdc;${mono};font-size:11px`,
  `<pre>${[
    ['mara.lindt@fjordpay.example', '203.0.113.9'],
    ['otis@fjordpay.example', '198.51.100.23'],
    ['yara.s@polder.example', '203.0.113.200'],
    ['ben.k@polder.example', '192.0.2.44'],
  ]
    .map(
      ([e, ip], i) =>
        `2026-12-28T09:1${i}:22Z level=info msg="login ok" user=${M(e)} ip=${O(ip)} session=${T(ch('0123456789abcdef', 24))} dur=${i + 12}ms`,
    )
    .join('\n')}</pre>`,
);
add(
  '24-slide-large',
  1280,
  1,
  `background:#123a63;color:#fff;${sans};font-size:44px`,
  `<h1>Contact</h1><p>${N('Ottoline Pembroke')}<br>${M('ottoline@pembroke.example')}<br>${P('+44 20 7946 0958')}`,
);
add(
  '25-grey-on-white-small',
  700,
  1,
  `background:#fff;color:#9aa0a6;${sans};font-size:11px`,
  `<p>Signed in as ${M('beppe.rossi@trattoria.example')} on 4 devices<p>Last sign in from ${O('Bologna, 203.0.113.15')}<p>Backup codes ${T('8841 2093')} ${T('1177 5620')}<p>Trusted contact: ${N('Giulia Rossi')}, ${P('+39 051 555 0119')}`,
);
add(
  '26-admin-users-jpg',
  1200,
  1,
  `${L};${sans};font-size:13px`,
  `<h2>Users</h2><table cellpadding=8 width=100%><tr style="color:#888"><td>User<td>Role<td>Email<td>Last seen</tr>${[
    ['Amara Okafor', 'aokafor@lagoon.example'],
    ['Henrik Dahl', 'henrik@lagoon.example'],
    ['Soo-jin Park', 'soojin.park@lagoon.example'],
    ['Mateusz Wójcik', 'm.wojcik@lagoon.example'],
  ]
    .map(
      ([a, b]) => `<tr style="border-top:1px solid #ddd"><td>${N(a)}<td>Admin<td>${M(b)}<td>today`,
    )
    .join('')}</table>`,
  true,
);
const b = await chromium.launch();
const truth = {};
for (const p of S) {
  const c = await b.newContext({ viewport: { width: p.w, height: 200 }, deviceScaleFactor: p.dpr });
  const g = await c.newPage();
  await g.setContent(
    `<meta charset=utf8><style>i{font-style:normal}body{margin:0;padding:18px;${p.style.replace(/"/g, "'")}}pre{font:inherit;white-space:pre-wrap;word-break:break-all;margin:0}</style>${p.html}`,
  );
  const f = `${p.name}.${p.jpg ? 'jpg' : 'png'}`;
  await g.screenshot({
    path: `${out}/${f}`,
    fullPage: true,
    ...(p.jpg ? { type: 'jpeg', quality: 80 } : {}),
  });
  truth[f] = await g.evaluate(
    (d) =>
      [...document.querySelectorAll('[data-k]')].map((e) => ({
        kind: e.dataset.k,
        boxes: [...e.getClientRects()].map((r) => ({
          x: Math.round(r.x * d),
          y: Math.round(r.y * d),
          w: Math.round(r.width * d),
          h: Math.round(r.height * d),
        })),
      })),
    p.dpr,
  );
  await c.close();
}
await b.close();
writeFileSync(`${out}/truth.json`, `${JSON.stringify(truth, null, 1)}\n`);
console.log(S.length, Object.values(truth).flat().length);
