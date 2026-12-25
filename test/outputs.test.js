import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { fails, quoted, redact, workflowCommand, writeOutputs } from '../src/outputs.js';
import { folder } from './helpers.js';

test('exit statuses fail according to fail-on', () => {
  const statuses = [0, 1, 2, 3, 4, 5, 9];
  /** @param {import('../types/index.js').FailOn} failOn */
  const failing = (failOn) => statuses.filter((status) => fails(status, failOn));
  assert.deepEqual(failing('error'), [2, 3, 5, 9]);
  assert.deepEqual(failing('blocked'), [2, 3, 4, 5, 9]);
  assert.deepEqual(failing('changes'), [1, 2, 3, 4, 5, 9]);
});

test('an output with new lines stays one output', (context) => {
  const file = join(folder(context), 'output');
  const value = 'first\nsecond=injected\nEOF\nother<<x';
  writeOutputs(file, { plan: value });
  const text = readFileSync(file, 'utf8');
  const [, delimiter] = /^plan<<(ghadelimiter_[0-9a-f-]+)\n/.exec(text) ?? [];
  assert.ok(delimiter);
  assert.equal(text, `plan<<${delimiter}\n${value}\n${delimiter}\n`);
});

test('messages and program output cannot run workflow commands', () => {
  assert.equal(workflowCommand('error', 'a%\r\n::set-env'), '::error::a%25%0D%0A::set-env');
  const [first, , last] = quoted('::error::x\n').split('\n');
  assert.equal(last, `::${first?.replace('::stop-commands::', '')}::`);
});

test('secrets are replaced', () => {
  assert.equal(redact('a tok b tok', ['tok', '']), 'a *** b ***');
});
