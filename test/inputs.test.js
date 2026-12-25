import assert from 'node:assert/strict';
import { test } from 'node:test';

import { InputError, readInputs } from '../src/inputs.js';

/** @param {Record<string, string>} inputs */
const read = (inputs) =>
  readInputs(
    Object.fromEntries(
      Object.entries(inputs).map(([name, value]) => [`INPUT_${name.toUpperCase()}`, value]),
    ),
  );

test('defaults', () => {
  const inputs = read({});
  assert.equal(inputs.command, 'plan');
  assert.equal(inputs.config, 'octoform.yml');
  assert.equal(inputs.version, '1.3.0');
  assert.equal(inputs.failOn, 'error');
  assert.equal(inputs.comment, true);
  assert.equal(inputs.verify, true);
  assert.equal(inputs.workingDirectory, '.');
});

test('owners are one per line', () => {
  assert.deepEqual(read({ owner: 'acme\r\n\n other-org \n' }).owners, ['acme', 'other-org']);
});

test('only exact versions are accepted', () => {
  assert.equal(read({ version: '10.0.2' }).version, '10.0.2');
  for (const version of ['^1.0.0', '1.0', 'latest', '1.0.0-rc.1', 'v1.0.0', '01.0.0', '1.0.0 x']) {
    assert.throws(() => read({ version }), InputError, version);
  }
});

test('values that read as options or span lines are refused', () => {
  const attempts = {
    config: ['--config=/etc/passwd', '-x', 'a\nb'],
    owner: ['--yes', 'acme\n--yes', 'a b', 'a;rm -rf'],
    repo: ['--repo=x', '-r', 'a b', 'a/b/c'],
    type: ['--strict', 'a\nb'],
    out: ['--plan', 'a\0b'],
    'working-directory': ['-C', 'a\nb'],
  };
  for (const [name, values] of Object.entries(attempts)) {
    for (const value of values) {
      assert.throws(() => read({ [name]: value }), InputError, `${name} ${value}`);
    }
  }
});

test('choices, flags and tokens are checked', () => {
  assert.throws(() => read({ command: 'apply' }), InputError);
  assert.throws(() => read({ 'fail-on': 'never' }), InputError);
  assert.throws(() => read({ comment: 'yes' }), InputError);
  assert.throws(() => read({ verify: '0' }), InputError);
  assert.throws(() => read({ token: 'abc\ndef' }), InputError);
});

test('an input the command does not use is refused', () => {
  assert.throws(() => read({ command: 'validate', owner: 'acme' }), InputError);
  assert.throws(() => read({ command: 'validate', repo: 'x' }), InputError);
  assert.throws(() => read({ command: 'audit', type: 'library' }), InputError);
  assert.throws(() => read({ command: 'audit', out: 'plan.json' }), InputError);
});
