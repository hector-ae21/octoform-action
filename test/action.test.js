import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { run } from '../src/action.js';
import { fakeBin, fakeFetch, folder } from './helpers.js';

const TOKEN = 'ghs_readtoken123';
const COMMENT_TOKEN = 'ghs_commenttoken456';

/**
 * @param {import('node:test').TestContext} context
 * @param {Record<string, string>} extra
 * @param {number} [writeStatus]
 */
async function acting(context, extra, writeStatus = 201) {
  const path = folder(context);
  const bin = fakeBin(path);
  writeFileSync(join(path, 'event.json'), '{ "pull_request": { "number": 7 } }');
  const env = {
    ...process.env,
    GITHUB_WORKSPACE: path,
    RUNNER_TEMP: path,
    GITHUB_OUTPUT: join(path, 'output'),
    GITHUB_STEP_SUMMARY: join(path, 'summary'),
    GITHUB_EVENT_PATH: join(path, 'event.json'),
    GITHUB_REPOSITORY: 'acme/repo',
    INPUT_TOKEN: TOKEN,
    'INPUT_COMMENT-TOKEN': COMMENT_TOKEN,
    FAKE_STATUS: '1',
    FAKE_STDERR: `leak ${TOKEN}\n::error::forged\n`,
    FAKE_DOCUMENT: JSON.stringify({
      exitCode: 1,
      owners: [
        {
          owner: 'acme',
          result: { changes: [{ repo: 'r', key: 'k', risk: 'normal', from: TOKEN, to: 1 }] },
        },
      ],
    }),
    ...extra,
  };
  const { fetch, calls } = fakeFetch((method) =>
    method === 'GET' ? { body: [] } : { status: writeStatus },
  );
  /** @type {string[]} */
  const logs = [];
  const status = await run(env, {
    fetch,
    install: async () => bin,
    log: (/** @type {string} */ text) => logs.push(text),
  });
  const read = (/** @type {string} */ name) => {
    try {
      return readFileSync(join(path, name), 'utf8');
    } catch {
      return '';
    }
  };
  return { status, logs: logs.join('\n'), calls, output: read('output'), summary: read('summary') };
}

test('reports a run and shows no token anywhere', async (context) => {
  const done = await acting(context, {});
  assert.equal(done.status, 0);
  assert.match(done.output, /exit-code<<\S+\n1\n/);
  assert.match(done.output, /changes<<\S+\n1\n/);
  const resultFile = /result<<\S+\n(.+)\n/.exec(done.output)?.[1] ?? '';
  const posted = done.calls.find((call) => call.method === 'POST')?.body;
  assert.ok(posted.includes('**Totals:** 1 change'));
  const masked = done.logs.split('\n').filter((line) => !line.startsWith('::add-mask::'));
  for (const text of [
    masked.join('\n'),
    done.output,
    done.summary,
    posted,
    readFileSync(resultFile, 'utf8'),
  ]) {
    assert.ok(!text.includes(TOKEN) && !text.includes(COMMENT_TOKEN));
  }
  assert.ok(done.logs.includes(`::add-mask::${TOKEN}`));
  assert.match(done.logs, /::stop-commands::(\S+)\nleak \*\*\*\n::error::forged\n::\1::/);
});

test('fail-on changes fails the step after reporting', async (context) => {
  const done = await acting(context, { 'INPUT_FAIL-ON': 'changes' });
  assert.equal(done.status, 1);
  assert.ok(done.summary.includes('### Octoform plan'));
  assert.ok(done.logs.includes('::error::Octoform ended with exit status 1'));
});

test('comment false writes no comment', async (context) => {
  const done = await acting(context, { INPUT_COMMENT: 'false' });
  assert.equal(done.calls.length, 0);
});

test('a forbidden comment is a notice', async (context) => {
  const done = await acting(context, {}, 403);
  assert.equal(done.status, 0);
  assert.ok(done.logs.includes('::notice::'));
});

test('a refused input fails before anything runs', async (context) => {
  const done = await acting(context, { INPUT_VERSION: 'latest' });
  assert.equal(done.status, 1);
  assert.equal(done.output, '');
  assert.equal(done.calls.length, 0);
});
