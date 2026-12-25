import { statSync } from 'node:fs';
import { resolve } from 'node:path';

import { childEnv } from './process.js';

/** @typedef {import('../types/index.js').Inputs} Inputs */
/** @typedef {import('../types/index.js').Env} Env */
/** @typedef {import('../types/index.js').Execute} Execute */
/** @typedef {import('../types/index.js').OctoformDocument} OctoformDocument */

/**
 * @param {Inputs} inputs
 * @returns {string[]} The arguments of the one command the inputs ask for.
 */
export function buildArguments({ command, config, owners, repo, type, out }) {
  return [
    ...(command === 'validate' ? ['config', 'validate'] : [command]),
    '--config',
    config,
    ...owners.flatMap((owner) => ['--owner', owner]),
    ...(repo ? ['--repo', repo] : []),
    ...(type ? ['--type', type] : []),
    ...(out ? ['--out', out] : []),
    '--format',
    'json',
  ];
}

/**
 * @param {string} stdout
 * @returns {OctoformDocument | undefined}
 */
function parsed(stdout) {
  try {
    const document = JSON.parse(stdout);
    return typeof document?.exitCode === 'number' ? document : undefined;
  } catch {
    return undefined;
  }
}

/** @param {string} path */
function stamp(path) {
  const found = statSync(path, { throwIfNoEntry: false });
  return found?.isFile() ? `${found.ino}:${found.mtimeMs}:${found.size}` : undefined;
}

/**
 * Run Octoform. Only `plan` and `audit` receive the token, through
 * `GITHUB_TOKEN`.
 *
 * @param {object} options
 * @param {Inputs} options.inputs
 * @param {string} options.bin
 * @param {string} options.cwd
 * @param {Env} options.env
 * @param {Execute} options.execute
 */
export async function runOctoform({ inputs, bin, cwd, env, execute }) {
  const target = inputs.out ? resolve(cwd, inputs.out) : undefined;
  const before = target && stamp(target);
  const child = childEnv(env);
  if (inputs.command !== 'validate' && inputs.token) child.GITHUB_TOKEN = inputs.token;
  const done = await execute(process.execPath, [bin, ...buildArguments(inputs)], {
    cwd,
    env: child,
  });
  const after = target && stamp(target);
  return {
    exitCode: done.status,
    stdout: done.stdout,
    stderr: done.stderr,
    document: parsed(done.stdout),
    plan: after && after !== before ? target : undefined,
  };
}
