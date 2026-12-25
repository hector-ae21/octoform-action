import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { InstallError, install, npmCommand } from '../src/install.js';
import { folder } from './helpers.js';

/** @typedef {import('../types/index.js').Execute} Execute */

const PROVENANCE = '{ "provenance": { "predicateType": "https://slsa.dev/provenance/v1" } }';

/**
 * @param {string} tempDir
 * @param {{ verify?: boolean, failing?: string, attestations?: string }} [options]
 */
async function installing(tempDir, { verify = true, failing, attestations = PROVENANCE } = {}) {
  /** @type {Array<{ args: string[], env: Record<string, string | undefined> }>} */
  const calls = [];
  /** @type {Execute} */
  const execute = async (file, args, { env }) => {
    calls.push({ args: [file, ...args], env });
    if (args.includes('install')) {
      const root = join(tempDir, 'octoform-1.0.0', 'node_modules', '@hector21', 'octoform');
      mkdirSync(root, { recursive: true });
      writeFileSync(join(root, 'package.json'), '{ "bin": { "octoform": "bin/octoform.js" } }');
    }
    const stdout = args.includes('view') ? attestations : '';
    return { status: failing && args.includes(failing) ? 1 : 0, stdout, stderr: '' };
  };
  const env = { ...process.env, INPUT_TOKEN: 'secret', GITHUB_TOKEN: 'ambient', GH_TOKEN: 'gh' };
  const bin = await install({
    version: '1.0.0',
    tempDir,
    verify,
    env,
    execute,
    log: () => {},
  });
  return { bin, calls };
}

test('installs an exact version and verifies it, without any token', async (context) => {
  const tempDir = folder(context);
  const { bin, calls } = await installing(tempDir);
  assert.ok(bin.endsWith(join('@hector21', 'octoform', 'bin', 'octoform.js')));
  assert.equal(calls.length, 3);
  const [first, second, third] = calls;
  assert.ok(first && second && third);
  assert.ok(third.args.includes('view') && third.args.includes('dist.attestations'));
  for (const flag of ['--ignore-scripts', '--no-audit', '--no-fund', '@hector21/octoform@1.0.0']) {
    assert.ok(first.args.includes(flag), flag);
  }
  assert.ok(second.args.includes('audit') && second.args.includes('signatures'));
  for (const { args, env } of calls) {
    assert.ok(args.includes('--registry=https://registry.npmjs.org/'));
    assert.equal(env.INPUT_TOKEN, undefined);
    assert.equal(env.GITHUB_TOKEN, undefined);
    assert.equal(env.GH_TOKEN, undefined);
  }
});

test('verification can be turned off', async (context) => {
  const { calls } = await installing(folder(context), { verify: false });
  assert.equal(calls.length, 1);
});

test('a failed installation or verification fails', async (context) => {
  await assert.rejects(installing(folder(context), { failing: 'install' }), InstallError);
  await assert.rejects(installing(folder(context), { failing: 'signatures' }), InstallError);
});

test('the package itself must have provenance', async (context) => {
  const without = ['', '{ "url": "x" }', '{ "provenance": { "predicateType": "other" } }'];
  for (const attestations of without) {
    await assert.rejects(installing(folder(context), { attestations }), /no provenance/);
  }
  await assert.rejects(installing(folder(context), { failing: 'view' }), InstallError);
});

test('on Windows npm is run through Node, not through a shell', (context) => {
  const path = folder(context);
  const cli = join(path, 'node_modules', 'npm', 'bin', 'npm-cli.js');
  mkdirSync(join(cli, '..'), { recursive: true });
  writeFileSync(cli, '');
  assert.deepEqual(npmCommand({ Path: path }, 'win32', 'node.exe'), {
    file: 'node.exe',
    args: [cli],
  });
  assert.deepEqual(npmCommand({}, 'linux'), { file: 'npm', args: [] });
});
