import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readInputs } from '../src/inputs.js';
import { execute } from '../src/process.js';
import { buildArguments, runOctoform } from '../src/run.js';
import { fakeBin, folder } from './helpers.js';

/** @param {Record<string, string>} inputs */
const read = (inputs) =>
  readInputs(
    Object.fromEntries(
      Object.entries(inputs).map(([name, value]) => [`INPUT_${name.toUpperCase()}`, value]),
    ),
  );

test('builds the arguments of each command', () => {
  assert.deepEqual(buildArguments(read({ command: 'validate' })), [
    'config',
    'validate',
    '--config',
    'octoform.yml',
    '--format',
    'json',
  ]);
  assert.deepEqual(
    buildArguments(read({ owner: 'a\nb', repo: 'a/x', type: 'my type', out: 'p.json' })),
    [
      'plan',
      '--config',
      'octoform.yml',
      '--owner',
      'a',
      '--owner',
      'b',
      '--repo',
      'a/x',
      '--type',
      'my type',
      '--out',
      'p.json',
      '--format',
      'json',
    ],
  );
});

test('shell characters reach the program as one argument', async (context) => {
  const cwd = folder(context);
  const config = 'a b; echo $(whoami) & "x".yml';
  const done = await runOctoform({
    inputs: read({ config, token: 'secret' }),
    bin: fakeBin(cwd),
    cwd,
    env: { ...process.env, GH_TOKEN: 'ambient', INPUT_TOKEN: 'secret' },
    execute,
  });
  const document = /** @type {any} */ (done.document);
  assert.equal(document.args[2], config);
  assert.deepEqual(document.seen, { token: 'secret', gh: null, inputs: [] });
});

test('validate gets no token', async (context) => {
  const cwd = folder(context);
  const done = await runOctoform({
    inputs: read({ command: 'validate', token: 'secret' }),
    bin: fakeBin(cwd),
    cwd,
    env: { ...process.env, GITHUB_TOKEN: 'ambient' },
    execute,
  });
  assert.equal(/** @type {any} */ (done.document).seen.token, null);
});

test('the plan path is reported only when it was written', async (context) => {
  const cwd = folder(context);
  const bin = fakeBin(cwd);
  const inputs = read({ out: 'plan.json' });
  const saved = await runOctoform({ inputs, bin, cwd, env: process.env, execute });
  assert.ok(saved.plan?.endsWith('plan.json'));
  const untouched = await runOctoform({
    inputs,
    bin,
    cwd,
    env: process.env,
    execute: async () => ({ status: 4, stdout: 'not json', stderr: '' }),
  });
  assert.equal(untouched.plan, undefined);
  assert.equal(untouched.document, undefined);
});
