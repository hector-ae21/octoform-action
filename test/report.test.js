import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cell, code } from '../src/markdown.js';
import { COMMENT_LIMIT, buildReport, isQuiet, render } from '../src/report.js';

/**
 * @param {import('../types/index.js').OctoformDocument | undefined} document
 * @param {import('../types/index.js').Command} [command]
 */
const build = (document, command = 'plan') =>
  buildReport({
    command,
    config: 'octoform.yml',
    version: '1.0.0',
    exitCode: document?.exitCode ?? 5,
    document,
  });

/** @param {import('../types/index.js').Report} report @param {number} [limit] */
const markdown = (report, limit = COMMENT_LIMIT) =>
  render(report, { limit, measure: (text) => text.length, pointer: 'See the job summary.' });

/** @param {string} row */
const columns = (row) => row.split(/(?<!\\)\|/).length - 2;

test('code spans hold any value', () => {
  assert.equal(code('@octo #1 <b>'), '`@octo #1 <b>`');
  assert.equal(code('a`b'), '``a`b``');
  assert.equal(code('`a``'), '``` `a`` ```');
  assert.equal(code('a\r\nb\u202ec'), '`a b c`');
  assert.equal(code(''), '`""`');
  assert.equal(code('abcdef', 3), '`abc...`');
  assert.equal(cell('a|b'), '`a\\|b`');
  assert.equal(cell('a\\|b'), '`a\\\u200b\\|b`');
});

test('destructive changes come first and are marked in words', () => {
  const report = build({
    exitCode: 4,
    owners: [
      {
        owner: 'acme',
        result: {
          changes: [
            { repo: 'one', key: 'a', risk: 'normal', from: false, to: true },
            { repo: 'two|x', key: 'b', risk: 'destructive', from: '@team `x`\n<img>', to: null },
            { key: 'c', risk: 'sensitive' },
          ],
          blocked: [{ repo: 'one', key: 'd', risk: 'normal', blocked: 'See #12 | @me' }],
          errors: [{ repo: 'three', message: '</details>' }],
        },
      },
      { owner: 'other', error: { message: 'no access' } },
    ],
  });
  assert.deepEqual(report.counts, { changes: 3, destructive: 1, blocked: 1, errors: 2 });
  const text = markdown(report);
  assert.ok(text.indexOf('**destructive**') < text.indexOf('`one`'));
  assert.ok(text.includes('| (organization) | `c` | not read | not read | `sensitive` |'));
  assert.ok(text.includes('``@team `x` <img>``'));
  assert.ok(text.includes('`See #12 \\| @me`'));
  const row = text.split('\n').find((line) => line.includes('destructive**'));
  assert.equal(columns(row ?? ''), 5);
});

test('warnings are shown and escaped', () => {
  const warnings = Array.from({ length: 12 }, (_, index) => ({ message: `@all #${index}\n<b>` }));
  const report = build({
    exitCode: 4,
    warnings,
    owners: [
      {
        owner: 'acme',
        warnings: [{ message: 'owner `note`' }],
        result: {
          changes: [
            { repo: 'r', key: 'a', risk: 'normal', warning: 'Irreversible | @me' },
            { repo: 'r', key: 'b', risk: 'normal' },
          ],
          blocked: [{ repo: 'r', key: 'c', risk: 'normal', blocked: 'No.', warning: 'Also this.' }],
        },
      },
    ],
  });
  const text = markdown(report);
  assert.ok(text.includes('| Repository | Key | From | To | Risk | Warning |'));
  assert.ok(text.includes('| `Irreversible \\| @me` |'));
  assert.ok(text.includes('| `c` | `No.` | `Also this.` |'));
  assert.ok(text.includes('- `@all #0 <b>`'));
  assert.ok(text.includes('- 2 more warnings not listed.'));
  assert.ok(!text.includes('@all #10'));
  assert.ok(text.includes('- `` owner `note` ``'));
});

test('audit findings and validation results are listed', () => {
  const audit = build(
    {
      exitCode: 4,
      owners: [
        {
          owner: 'acme',
          result: {
            findings: [{ repository: 'x', code: 'audit.no-topics', message: 'No topics.' }],
            unchecked: true,
          },
        },
      ],
    },
    'audit',
  );
  assert.equal(audit.counts.changes, 1);
  assert.equal(audit.counts.blocked, 1);
  const valid = markdown(
    build({ exitCode: 0, result: { owners: [{ owner: 'acme', types: 1, repos: 0 }] } }, 'validate'),
  );
  assert.ok(valid.includes('| `acme` | `1` | `0` |'));
  assert.ok(valid.includes('There is nothing to change.'));
});

test('a run without a result is an error', () => {
  const report = build(undefined);
  assert.equal(report.counts.errors, 1);
  assert.equal(isQuiet(report.counts, 5), false);
});

test('a long report is cut between rows and says how many are left', () => {
  const changes = Array.from({ length: 3000 }, (_, index) => ({
    repo: `repository-${index}`,
    key: 'merge.delete_branch_on_merge',
    risk: 'normal',
    from: false,
    to: true,
  }));
  const report = build({ exitCode: 1, owners: [{ owner: 'acme', result: { changes } }] });
  const text = markdown(report);
  assert.ok(text.length <= COMMENT_LIMIT);
  const rows = text.split('\n').filter((line) => line.startsWith('| `repository-'));
  assert.ok(rows.every((row) => row.endsWith('|') && columns(row) === 5));
  assert.ok(text.includes(`${3000 - rows.length} rows are left out`));
  assert.ok(text.trimEnd().endsWith('See the job summary.'));
  const small = markdown(report, 400);
  assert.ok(small.length <= 400);
  assert.ok(small.includes('3000 rows are left out'));
});
