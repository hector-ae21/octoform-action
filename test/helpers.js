import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * A folder that is removed when the test ends.
 *
 * @param {import('node:test').TestContext} context
 * @returns {string}
 */
export function folder(context) {
  const path = mkdtempSync(join(tmpdir(), 'octoform-action-'));
  context.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

/**
 * An executable that stands for Octoform. It writes the document given in
 * `FAKE_DOCUMENT`, or what it was called with.
 *
 * @param {string} path The folder to write it in.
 * @returns {string}
 */
export function fakeBin(path) {
  const bin = join(path, 'octoform.cjs');
  writeFileSync(
    bin,
    `const fs = require('node:fs');
const args = process.argv.slice(2);
const out = args.indexOf('--out');
if (out !== -1) fs.writeFileSync(args[out + 1], '{}');
process.stderr.write(process.env.FAKE_STDERR ?? '');
const status = Number(process.env.FAKE_STATUS ?? 0);
const seen = { token: process.env.GITHUB_TOKEN ?? null, gh: process.env.GH_TOKEN ?? null,
  inputs: Object.keys(process.env).filter((name) => name.startsWith('INPUT_')) };
process.stdout.write(process.env.FAKE_DOCUMENT ??
  JSON.stringify({ exitCode: status, args, seen }));
process.exitCode = status;
`,
  );
  return bin;
}

/**
 * A `fetch` that answers from a function and records what it was asked.
 *
 * @param {(method: string, url: string) => { status?: number, body?: unknown, link?: string }} answer
 */
export function fakeFetch(answer) {
  /** @type {Array<{ method: string, url: string, headers: any, body: any }>} */
  const calls = [];
  const fetch = /** @type {typeof globalThis.fetch} */ (
    async (url, init) => {
      const method = init?.method ?? 'GET';
      calls.push({
        method,
        url: String(url),
        headers: init?.headers,
        body: init?.body ? JSON.parse(String(init.body)).body : undefined,
      });
      const { status = 200, body = {}, link } = answer(method, String(url));
      return new Response(JSON.stringify(body), {
        status,
        headers: link ? { link } : {},
      });
    }
  );
  return { fetch, calls };
}
