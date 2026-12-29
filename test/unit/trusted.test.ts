import { expect, test } from 'vitest';
import { only, policy } from '../../src/trusted.ts';

test('the policy of the browser keeps the address it was made for', () => {
  const rules = policy(window.trustedTypes, only('./engine/worker.js'));
  expect(String(rules.createScriptURL('./engine/worker.js'))).toBe('./engine/worker.js');
});

test('another address is refused', () => {
  const rules = policy(window.trustedTypes, only('./engine/worker.js'));
  expect(() => rules.createScriptURL('https://elsewhere.test/worker.js')).toThrow(
    'not a worker of this page',
  );
});

test('a browser without trusted types takes the rules as they are', () => {
  const rules = policy(undefined, only('a.js'));
  expect(rules.createScriptURL('a.js')).toBe('a.js');
  expect(() => rules.createScriptURL('b.js')).toThrow(TypeError);
});

test('a factory is asked for the policy of this project', () => {
  const names: string[] = [];
  const rules = policy(
    {
      createPolicy(name, given) {
        names.push(name);
        return given;
      },
    },
    only('a.js'),
  );
  expect(names).toEqual(['shotcover']);
  expect(rules.createScriptURL('a.js')).toBe('a.js');
});
