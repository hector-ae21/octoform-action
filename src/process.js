import { spawn } from 'node:child_process';

/** @typedef {import('../types/index.js').Env} Env */
/** @typedef {import('../types/index.js').Execute} Execute */

/**
 * A copy of the environment without the inputs of the action and without any
 * GitHub token.
 *
 * @param {Env} env
 * @returns {Env}
 */
export function childEnv(env) {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => !/^INPUT_/i.test(name) && !/^(GITHUB|GH)_TOKEN$/i.test(name),
    ),
  );
}

/** @type {Execute} */
export function execute(file, args, { cwd, env }) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (status) => resolve({ status: status ?? 5, stdout, stderr }));
  });
}
