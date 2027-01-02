import { describe, expect, test } from 'vitest';
import { area, overlap } from '../../src/geometry.ts';
import { dedupe, type Finding, find, luhn, mod97, nameCounts } from '../../src/kinds.ts';
import type { Line } from '../../src/passes.ts';

/** Lines of words, each word 50 wide and 20 high, 60 apart, each line 30 below the last. */
function lines(...texts: string[]): Line[] {
  return texts.map((text, row) => ({
    words: text.split(' ').map((part, column) => ({
      text: part,
      confidence: 90,
      box: { x: column * 60, y: row * 30, w: 50, h: 20 },
    })),
  }));
}

function kindsOf(found: readonly Finding[], sure = true): string[] {
  return found.filter((finding) => finding.sure === sure).map((finding) => finding.kind);
}

describe('mail addresses', () => {
  test('are found, also when the reader put spaces around the marks', () => {
    expect(kindsOf(find(lines('write to marlou.veenstra@voorbeeld.test now')))).toContain('mail');
    expect(kindsOf(find(lines('write to marlou . veenstra @ voorbeeld . test now')))).toContain(
      'mail',
    );
  });

  test('a mark that is not an address is shown, not covered', () => {
    const found = find(lines('login jMRgfP01R90q4@db. 12345'));
    expect(kindsOf(found, false)).toEqual(['mail']);
    expect(kindsOf(found)).toEqual([]);
  });

  test('an address gives its words as names to cover elsewhere', () => {
    const found = find(lines('marlou.veenstra@voorbeeld.test', 'thanks Marlou'));
    expect(found.filter((finding) => finding.kind === 'name')).toHaveLength(1);
  });

  test('a general address gives no name', () => {
    const found = find(lines('info@voorbeeld.test', 'send info please'));
    expect(kindsOf(found)).toEqual(['mail']);
  });
});

describe('tokens', () => {
  const samples = [
    ['ghp', '_0123456789abcdefghijklmnopqrstuvwxyzAB'],
    ['AKIA', 'ABCDEFGHIJKLMNOP'],
    ['sk', '_live_0123456789abcdefghij'],
    ['xoxb', '-12345678901-12345678901-abcdefghijklmnopqr'],
    ['glpat', '-abcdefghijklmnopqrstu'],
    ['npm', '_0123456789abcdefghijklmnopqrstuvwxyz'],
    ['eyJhbGciOiJIUzI1NiJ9abc', '.eyJzdWIiOiIxMjM0NTY3ODkwIn0abc.dGVzdHNpZ25hdHVyZQ'],
  ].map(([head, tail]) => `${head}${tail}`);
  test.each(samples)('a made up token of the form %s is a token', (sample) => {
    expect(kindsOf(find(lines(`value ${sample}`)))).toEqual(['token']);
  });

  test('a value after a label is a token, the label is not', () => {
    const found = find(lines('PASSWORD=hunter2hunter2'));
    expect(kindsOf(found)).toEqual(['token']);
    expect(kindsOf(find(lines('password: ok')))).toEqual([]);
  });

  test('a bearer value and a password in an address are tokens', () => {
    expect(kindsOf(find(lines('Authorization: Bearer abcdef0123456789abcdef')))).toContain('token');
    expect(kindsOf(find(lines('postgres://app:s3cretpass@db.test/shop')))).toContain('token');
  });

  test('a long mixed string is a token, a commit hash is not', () => {
    expect(kindsOf(find(lines('Zq81LmN4xV7bTr2KcY9dWe5HsJ3uPa6F')))).toEqual(['token']);
    expect(kindsOf(find(lines('commit 4f1c2b7e90d3a1b8c5e6f70912ab34cd56ef7890')))).toEqual([]);
    expect(kindsOf(find(lines('commit 4f1c2b7e90d3a1b8c5e6170912ab34cd56ef0a90')))).toEqual([]);
  });

  test('a token that went on to the next line is covered on both lines', () => {
    const found = find(lines(`KEY=${'ghp'}_0123456789abcdefghijklmnopqrstuvwxyz`, 'ABCDEF012345'));
    expect(found.filter((finding) => finding.kind === 'token')).toHaveLength(2);
    const other = find(
      lines(`KEY=${'ghp'}_0123456789abcdefghijklmnopqrstuvwxyz`, 'next line here'),
    );
    expect(found.length).toBeGreaterThan(other.length);
  });

  test('a path is not a token', () => {
    expect(kindsOf(find(lines('/usr/local/lib/python3.12/site-packages/abcdefgh1234')))).toEqual(
      [],
    );
  });
});

describe('numbers', () => {
  test('a card number in groups is covered, also when a digit was misread and the check fails', () => {
    expect(kindsOf(find(lines('card 4111 1111 1111 1111 ok')))).toEqual(['card']);
    expect(kindsOf(find(lines('card 4111 1111 1111 1112 ok')))).toEqual(['card']);
  });

  test('sixteen digits that are not in groups and fail the check are not a card number', () => {
    expect(kindsOf(find(lines('id 4111111111111112 ok')))).toEqual([]);
  });

  test('a card number with letters for digits is still checked', () => {
    expect(kindsOf(find(lines('card 4111 1111 1111 l111 ok')))).toEqual(['card']);
  });

  test('an IBAN is covered whether or not the check holds, because a misread digit breaks the check', () => {
    expect(kindsOf(find(lines('pay NL91 ABNA 0417 1643 00 today')))).toEqual(['iban']);
    expect(kindsOf(find(lines('pay NL92 ABNA 0417 1643 00 today')))).toEqual(['iban']);
    expect(kindsOf(find(lines('pay NLO6 ABNA 0417 1643 00 today')))).toEqual(['iban']);
  });

  test('phone numbers are found, dates and versions are not', () => {
    expect(kindsOf(find(lines('call +44 7700 900123 now')))).toEqual(['phone']);
    expect(kindsOf(find(lines('call (202) 555-0147 now')))).toEqual(['phone']);
    expect(kindsOf(find(lines('call 020 12345678 now')))).toEqual(['phone']);
    expect(kindsOf(find(lines('at 2026-12-29 10:41:12 v1.2.3.4567')))).toEqual([]);
  });

  test('the checks themselves', () => {
    expect(luhn('4111111111111111')).toBe(true);
    expect(luhn('4111111111111112')).toBe(false);
    expect(luhn('411')).toBe(false);
    expect(mod97('NL91ABNA0417164300')).toBe(true);
    expect(mod97('NL91ABNA0417164301')).toBe(false);
    expect(mod97('not an iban')).toBe(false);
  });
});

describe('places on a computer', () => {
  test('home paths and prompts are found', () => {
    expect(kindsOf(find(lines('open /Users/alice/work now')))).toContain('home');
    expect(kindsOf(find(lines('cd /home/alice/src')))).toContain('home');
    expect(kindsOf(find(lines('C:\\Users\\Alice\\Desktop')))).toContain('home');
    expect(kindsOf(find(lines('marlou@laptop:~/work$ ls')))).toContain('home');
  });

  test('a user name in a path is covered where it stands alone', () => {
    const found = find(lines('/Users/alice/work', 'owner is alice here'));
    expect(found.filter((finding) => finding.kind === 'name')).toHaveLength(1);
  });
});

describe('names', () => {
  test('a name after a label is found, and the same word elsewhere', () => {
    const found = find(lines('Author: Ilse Veenstra <x>', 'thanks Ilse, call Veenstra'));
    expect(found.filter((finding) => finding.kind === 'name')).toHaveLength(4);
  });

  test('a name after a greeting and a closing is found', () => {
    expect(kindsOf(find(lines('Hi Tamsin, hello')))).toEqual(['name']);
    expect(kindsOf(find(lines('Regards,', 'Okke de Wit')))).toEqual(['name', 'name', 'name']);
  });

  test('a name with a particle keeps it out of the end', () => {
    const found = find(lines('From: Joost van'));
    expect(found.filter((finding) => finding.kind === 'name')).toHaveLength(1);
  });

  test('the list of names covers every word of every name', () => {
    const found = find(lines('met Sander Jacobi en sander'), { names: ['Sander Jacobi'] });
    expect(found.filter((finding) => finding.kind === 'name')).toHaveLength(3);
  });

  test('without a label and without a list a name is not found', () => {
    expect(kindsOf(find(lines('Sander said hello')))).toEqual([]);
  });
});

test('one place has one finding: the surer and the stronger kind win', () => {
  const box = { x: 0, y: 0, w: 50, h: 20 };
  const kept = dedupe([
    { kind: 'name', box, sure: true },
    { kind: 'mail', box, sure: false },
    { kind: 'token', box: { ...box, x: 2 }, sure: true },
    { kind: 'phone', box: { x: 300, y: 0, w: 50, h: 20 }, sure: true },
  ]);
  expect(kept.map((finding) => `${finding.kind}:${finding.sure}`)).toEqual([
    'token:true',
    'phone:true',
  ]);
});

describe('what was read in part is covered whole', () => {
  test('the capitalised words that touch a known name are names too', () => {
    const found = find(lines('bjorn.h@skifabrik.example', 'Bjorn Halvorsen'));
    const names = found.filter((finding) => finding.kind === 'name');
    expect(names).toHaveLength(2);
  });

  test('a label is not taken for a name that grows from a known one', () => {
    const found = find(lines('Author: Priya Raman <praman@fjordpay.example>'));
    const names = found.filter((finding) => finding.kind === 'name').map((finding) => finding.word);
    expect(names).toEqual(['priya', 'raman']);
  });

  test('a piece of an address that the reader cut off is taken with it', () => {
    const found = find(lines(`key ${'sk'}_live_0123456789abcdefghij_ tail99 now`));
    const token = found.find((finding) => finding.kind === 'token');
    expect(token?.box.w).toBe(110);
    expect(find(lines(`key ${'sk'}_live_0123456789abcdefghij tail99 now`))[0]?.box.w).toBe(50);
  });

  test('digit groups beside a found number are part of it', () => {
    const found = find(lines('pay NL91 ABNA 0417 1643 00 99 today'));
    const iban = found.find((finding) => finding.kind === 'iban');
    expect(iban?.box.w).toBeGreaterThanOrEqual(5 * 60 - 10);
  });
});

describe('what people write', () => {
  test.each(['06 5550 1427', '020 555 0142', '04 72 55 01 38', '917-555-0164', '(212) 555-0187'])(
    'the phone number %s is found',
    (number) => {
      expect(kindsOf(find(lines(`Tel ${number}`)))).toEqual(['phone']);
    },
  );

  test('a date, an invoice number and a version are not phone numbers', () => {
    expect(kindsOf(find(lines('Datum 14-12-2026 nummer 2026-0412 v1.2.3')))).toEqual([]);
  });

  test.each([
    'password is Winter!Shop44',
    'Wachtwoord: Lumiere-1973',
    'Mot de passe du portail : Lumiere-1973',
    'Zoom, passcode 884 201',
    'Backup codes 8841 2093',
    'Recovery k7fq-92mx-tt4b-z0pe',
    'Password appeltaart88',
  ])('a secret after the words in %s is covered', (text) => {
    expect(kindsOf(find(lines(text)))).toContain('token');
  });

  test('a label above its value covers the value', () => {
    const found = find(lines('Recovery code', 'k7fq 92mx'));
    expect(found.filter((finding) => finding.kind === 'token')).toHaveLength(1);
    const far = find([
      {
        words: [
          { text: 'Recovery', confidence: 90, box: { x: 0, y: 0, w: 50, h: 20 } },
          { text: 'code', confidence: 90, box: { x: 60, y: 0, w: 50, h: 20 } },
        ],
      },
      { words: [{ text: 'banana', confidence: 90, box: { x: 0, y: 400, w: 50, h: 20 } }] },
    ]);
    expect(far).toEqual([]);
  });

  test('names after the labels and greetings of other languages are found', () => {
    expect(kindsOf(find(lines('Von: Jürgen Müßig <x>')))).toContain('name');
    expect(kindsOf(find(lines('Aan: Mevrouw C. Brouwer')))).toEqual(['name', 'name', 'name']);
    expect(kindsOf(find(lines('Sehr geehrte Frau Großmann,')))).toEqual(['name', 'name']);
    expect(kindsOf(find(lines('Signed in as Nadia Kowalczyk')))).toEqual(['name', 'name']);
  });

  test('the sender line of a chat gives the name, and a mention too', () => {
    expect(kindsOf(find(lines('Dmitri 10:02')))).toEqual(['name']);
    expect(kindsOf(find(lines('do not post that, @dmitri')))).toEqual(['name']);
  });

  test('the word KeyError and the label Author are no secret', () => {
    expect(kindsOf(find(lines('KeyError: session', 'Author: Tamsin')))).not.toContain('token');
  });
});

describe('names that were typed', () => {
  test('are found inside words that join them to something else', () => {
    const found = find(lines("Marlies's Marlies/Tom MarliesB marlies_b other"), {
      names: ['Marlies'],
    });
    expect(found.filter((finding) => finding.kind === 'name')).toHaveLength(4);
  });

  test('are counted, and the ones that are not found say so', () => {
    const found = find(lines('met Marlies en marlies'), {
      names: ['Marlies', 'Quentin Fairweather'],
    });
    expect(nameCounts(found, ['Marlies', 'Quentin Fairweather', '  '])).toEqual([
      { name: 'Marlies', count: 2 },
      { name: 'Quentin Fairweather', count: 0 },
    ]);
  });
});

describe('nothing is left half covered', () => {
  function first(text: readonly Line[], at: number): Line {
    const line = text[at];
    if (line === undefined) {
      throw new Error('no such line');
    }
    return line;
  }

  /** The words of one line that no find covers. */
  function open(found: readonly Finding[], line: Line): string[] {
    return line.words
      .filter(
        (word) =>
          !found.some((one) => one.sure && overlap(one.box, word.box) > 0.9 * area(word.box)),
      )
      .map((word) => word.text);
  }

  test('an account number whose digits also pass as a card number is covered whole, as one find', () => {
    const text = lines('IBAN GB23 TEST 3217 4728 6155 17');
    const found = find(text);
    expect(open(found, first(text, 0))).toEqual(['IBAN']);
    expect(found).toHaveLength(1);
  });

  test('the rest of a token that the reader split in two is covered with it', () => {
    const key = ['npm_n120t0', 'jlnigsqriv4m8hwd'].join('');
    const text = lines(`GITHUB_TOKEN=${key} Lhzqt8kccvry2 expires tomorrow`);
    expect(open(find(text), first(text, 0))).toEqual(['expires', 'tomorrow']);
  });

  test('the beginning of a token that the reader split off is covered with it', () => {
    const text = lines('key eyJiKoAGhs4al pwaNKzgdOUKu71.eyJx71WPOFKn7uReaNMWUmMddVWe9xVNytCEY');
    expect(open(find(text), first(text, 0))).toEqual(['key']);
  });

  test('a token that was split and then runs over to the next lines is covered on each', () => {
    const text = lines(
      `API_TOKEN=${['Zq81LmN4xV7bTr2K', 'cY9dWe5HsJ3uPa6F'].join('')} St71i1gPI7tYKYeVaMVy`,
      'Lux5RFePeINtWKtDgT',
      'next words',
    );
    const found = find(text);
    expect(open(found, first(text, 0))).toEqual([]);
    expect(open(found, first(text, 1))).toEqual([]);
    expect(open(found, first(text, 2))).toEqual(['next', 'words']);
  });

  test('a name written against its label is covered, and the name beside it', () => {
    const text = lines('OWNER=Noor Tiemens');
    expect(open(find(text), first(text, 0))).toEqual([]);
    expect(open(find(lines('USER=admin ok')), first(lines('USER=admin ok'), 0))).toEqual([
      'USER=admin',
      'ok',
    ]);
  });

  test('a particle between two names is covered with them', () => {
    const text = lines('sander.rijn@voorbeeld.test', 'met Sander van Rijn gisteren');
    expect(open(find(text), first(text, 1))).toEqual(['met', 'gisteren']);
  });

  test('a capital I that was read as a small l does not leave a first name open', () => {
    const text = lines('ilse.jacobi@voorbeeld.test', 'lise Jacobi');
    expect(open(find(text), first(text, 1))).toEqual([]);
    const other = lines('ilse.jacobi@voorbeeld.test', 'last Jacobi');
    expect(open(find(other), first(other, 1))).toEqual(['last']);
  });
});

describe('a secret in JSON', () => {
  const made = ['hunter2', 'hunter2'].join('');
  test.each([
    `"password": "${made}"`,
    `"api_key": "${['abc123', 'def456'].join('')}"`,
    `"token": "${['s3cret', 'value99'].join('')}"`,
    `"client_secret" : "Zomer2026!"`,
    `'secret': 'appeltaart88'`,
    `\u201cpassword\u201d: \u201c${made}\u201d`,
    `"password":"${made}",`,
    `password\u201d: \u201d${made}\u201d`,
  ])('is found in %s', (text) => {
    expect(kindsOf(find(lines(text)))).toContain('token');
  });

  test('a short value and a field about something else are left alone', () => {
    expect(kindsOf(find(lines('"password": "",')))).toEqual([]);
    expect(kindsOf(find(lines('"theme": "darkdarkdark",')))).toEqual([]);
  });
});

describe('a label and its value that the reader returned as two lines', () => {
  const piece = (text: string, x: number, y: number): Line => ({
    words: [{ text, confidence: 90, box: { x, y, w: text.length * 10, h: 20 } }],
  });

  test.each(['"password":', 'Password:', 'API_KEY=', 'key":', 'Wachtwoord :'])(
    'the value right of %s on the same row is covered',
    (label) => {
      const value = piece('"Winter2026pass",', label.length * 10 + 25, 101);
      const found = find([piece(label, 0, 100), piece('next', 0, 130), value]);
      expect(found.filter((finding) => finding.kind === 'token')).toEqual([
        { kind: 'token', box: value.words[0]?.box, sure: true },
      ]);
    },
  );

  test('a value far away, on another row, too short, or left of the label is not taken', () => {
    const label = piece('"password":', 300, 100);
    expect(find([label, piece('"Winter2026pass"', 900, 100)])).toEqual([]);
    expect(find([label, piece('"Winter2026pass"', 430, 300)])).toEqual([]);
    expect(find([label, piece('"",', 430, 100)])).toEqual([]);
    expect(find([label, piece('Winter2026pass', 0, 100)])).toEqual([]);
    expect(find([piece('"theme":', 0, 100), piece('"Winter2026pass"', 110, 100)])).toEqual([]);
  });
});
