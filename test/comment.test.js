import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiError, marker, upsertComment } from '../src/comment.js';
import { fakeFetch } from './helpers.js';

const ID = marker('plan', 'octoform.yml');
const API = 'https://api.example.test';

/** @param {typeof fetch} fetch @param {boolean} [quiet] */
const upsert = (fetch, quiet = false) =>
  upsertComment({
    apiUrl: API,
    repository: 'acme/repo',
    number: 7,
    token: 'secret',
    marker: ID,
    body: 'report',
    quiet,
    fetch,
  });

/** @param {number} id @param {string} login @param {string} type @param {string} [body] */
const comment = (id, login, type, body = `${ID}\nold`) => ({ id, body, user: { login, type } });

test('the marker depends on the command and the configuration', () => {
  assert.match(ID, /^<!-- octoform-action:plan:[0-9a-f]{12} -->$/);
  assert.notEqual(ID, marker('audit', 'octoform.yml'));
  assert.notEqual(ID, marker('plan', 'policy/octoform.yml'));
  for (const narrowing of [{ owners: ['acme'] }, { repo: 'x' }, { type: 'library' }]) {
    assert.notEqual(ID, marker('plan', 'octoform.yml', narrowing));
  }
  assert.equal(
    marker('plan', 'octoform.yml', { owners: ['a', 'b'] }),
    marker('plan', 'octoform.yml', { owners: ['b', 'a'] }),
  );
});

test('creates a comment when there is none', async () => {
  const { fetch, calls } = fakeFetch((method, url) => {
    if (url.endsWith('/user')) return { status: 403 };
    return method === 'GET' ? { body: [comment(1, 'eve', 'User')] } : { status: 201 };
  });
  assert.equal(await upsert(fetch), 'created');
  const post = calls.at(-1);
  assert.equal(post?.method, 'POST');
  assert.equal(post?.body, `${ID}\nreport`);
  assert.equal(post?.headers['x-github-api-version'], '2026-03-10');
});

test('updates its own comment, found on a later page', async () => {
  const next = `${API}/repos/acme/repo/issues/7/comments?per_page=100&page=2`;
  const { fetch, calls } = fakeFetch((method, url) => {
    if (url.endsWith('/user')) return { body: { login: 'me' } };
    if (method !== 'GET') return {};
    return url === next
      ? { body: [comment(3, 'me', 'User')] }
      : {
          body: [comment(1, 'eve', 'User'), comment(2, 'me', 'User', `quoted ${ID}`)],
          link: `<${next}>; rel="next"`,
        };
  });
  assert.equal(await upsert(fetch), 'updated');
  assert.equal(calls.at(-1)?.method, 'PATCH');
  assert.ok(calls.at(-1)?.url.endsWith('/issues/comments/3'));
});

test('a next page elsewhere is not followed', async () => {
  const { fetch, calls } = fakeFetch((method) =>
    method === 'GET' ? { body: [], link: '<https://evil.test/x>; rel="next"' } : {},
  );
  await upsert(fetch);
  assert.ok(calls.every((call) => call.url.startsWith(API)));
});

test('updates a bot comment, also when there is nothing to report', async () => {
  const { fetch } = fakeFetch((method, url) => {
    if (url.endsWith('/user')) return { status: 403 };
    return method === 'GET' ? { body: [comment(9, 'github-actions[bot]', 'Bot')] } : {};
  });
  assert.equal(await upsert(fetch, true), 'updated');
});

test('creates nothing when there is nothing to report', async () => {
  const { fetch, calls } = fakeFetch(() => ({ body: [] }));
  assert.equal(await upsert(fetch, true), 'skipped');
  assert.ok(calls.every((call) => call.method === 'GET'));
});

test('a token that cannot write is not a failure', async () => {
  for (const status of [403, 404]) {
    const { fetch } = fakeFetch((method) => (method === 'GET' ? { body: [] } : { status }));
    assert.equal(await upsert(fetch), 'forbidden');
  }
});

test('any other refusal is a failure', async () => {
  const { fetch } = fakeFetch(() => ({ status: 500 }));
  await assert.rejects(upsert(fetch), ApiError);
});
