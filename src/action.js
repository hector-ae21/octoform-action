import { randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, relative, resolve, sep } from 'node:path';

import { marker, upsertComment } from './comment.js';
import { input, readInputs } from './inputs.js';
import { install } from './install.js';
import { fails, meaning, quoted, redact, workflowCommand, writeOutputs } from './outputs.js';
import { execute } from './process.js';
import { COMMENT_LIMIT, SUMMARY_LIMIT, buildReport, isQuiet, render } from './report.js';
import { runOctoform } from './run.js';

/** @typedef {import('../types/index.js').Env} Env */

/**
 * @param {Env} env
 * @returns {number | undefined} The pull request of the event, if it has one.
 */
function pullRequest(env) {
  if (!env.GITHUB_EVENT_PATH) return undefined;
  const number = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).pull_request?.number;
  return Number.isInteger(number) ? number : undefined;
}

/** @param {Env} env */
function runPointer(env) {
  const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: id } = env;
  return server && repo && id
    ? `See the [job summary](${server}/${repo}/actions/runs/${id}).`
    : 'See the job summary of the workflow run.';
}

/**
 * Run the action.
 *
 * @param {Env} env
 * @param {object} [dependencies]
 * @returns {Promise<number>} The exit status of the step.
 */
export async function run(env, dependencies = {}) {
  const deps = { fetch, execute, install, log: console.log, ...dependencies };
  const secrets = [input(env, 'token'), input(env, 'comment-token')].filter(Boolean);
  /** @param {string} name @param {string} message */
  const say = (name, message) => deps.log(workflowCommand(name, redact(message, secrets)));

  try {
    for (const value of secrets) deps.log(workflowCommand('add-mask', value));
    const inputs = readInputs(env);

    const workspace = env.GITHUB_WORKSPACE ?? process.cwd();
    const cwd = resolve(workspace, inputs.workingDirectory);
    if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error('Input "working-directory" is not a folder.');
    }
    const tempDir = env.RUNNER_TEMP ?? tmpdir();

    const bin = await deps.install({
      version: inputs.version,
      tempDir,
      verify: inputs.verify,
      env,
      execute: deps.execute,
      log: deps.log,
      secrets,
    });
    const done = await runOctoform({ inputs, bin, cwd, env, execute: deps.execute });
    if (done.stderr) deps.log(quoted(redact(done.stderr, secrets)));

    let resultFile = '';
    let document;
    if (done.document) {
      const text = redact(done.stdout, secrets);
      document = JSON.parse(text);
      resultFile = join(tempDir, `octoform-result-${randomUUID()}.json`);
      writeFileSync(resultFile, text);
    }

    const report = buildReport({
      command: inputs.command,
      config: inputs.config,
      version: inputs.version,
      exitCode: done.exitCode,
      document,
    });
    const { counts } = report;
    writeOutputs(env.GITHUB_OUTPUT, {
      'exit-code': String(done.exitCode),
      changes: String(counts.changes),
      blocked: String(counts.blocked),
      errors: String(counts.errors),
      result: resultFile,
      plan: done.plan ?? '',
    });

    if (env.GITHUB_STEP_SUMMARY) {
      const summary = render(report, {
        limit: SUMMARY_LIMIT,
        measure: (text) => Buffer.byteLength(text),
        pointer: 'The complete result is in the file that the `result` output names.',
      });
      appendFileSync(env.GITHUB_STEP_SUMMARY, redact(summary, secrets));
    }

    const number = inputs.comment ? pullRequest(env) : undefined;
    if (number !== undefined && inputs.commentToken && env.GITHUB_REPOSITORY) {
      const config = relative(workspace, resolve(cwd, inputs.config)).split(sep).join(posix.sep);
      const id = marker(inputs.command, config, inputs);
      const body = render(report, {
        limit: COMMENT_LIMIT - id.length - 1,
        measure: (text) => text.length,
        pointer: runPointer(env),
      });
      const outcome = await upsertComment({
        apiUrl: env.GITHUB_API_URL ?? 'https://api.github.com',
        repository: env.GITHUB_REPOSITORY,
        number,
        token: inputs.commentToken,
        marker: id,
        body: redact(body, secrets),
        quiet: isQuiet(counts, done.exitCode),
        fetch: deps.fetch,
      });
      if (outcome === 'forbidden') {
        say('notice', 'The pull request comment was not written: the token cannot write it.');
      }
    }

    if (!fails(done.exitCode, inputs.failOn)) return 0;
    say('error', `Octoform ended with exit status ${done.exitCode}: ${meaning(done.exitCode)}.`);
    return 1;
  } catch (error) {
    say('error', error instanceof Error ? error.message : String(error));
    return 1;
  }
}
