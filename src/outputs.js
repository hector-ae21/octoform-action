import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';

/** @typedef {import('../types/index.js').FailOn} FailOn */

/** @type {Record<number, string>} */
const MEANINGS = {
  0: 'success',
  1: 'changes or findings are pending',
  2: 'the command line or the configuration was not understood',
  3: 'the token is missing or was refused',
  4: 'something is blocked or could not be read',
  5: 'something failed',
};

/** @type {Record<FailOn, number[]>} */
const PASSING = {
  error: [0, 1, 4],
  blocked: [0, 1],
  changes: [0],
};

/**
 * @param {number} status An exit status of Octoform.
 * @returns {string}
 */
export function meaning(status) {
  return MEANINGS[status] ?? 'unknown exit status';
}

/**
 * Whether an exit status of Octoform fails the step. An unknown status does.
 *
 * @param {number} status
 * @param {FailOn} failOn
 * @returns {boolean}
 */
export function fails(status, failOn) {
  return !PASSING[failOn].includes(status);
}

/**
 * @param {string} text
 * @param {string[]} secrets
 * @returns {string} The text with every secret replaced.
 */
export function redact(text, secrets) {
  return secrets.filter(Boolean).reduce((held, value) => held.replaceAll(value, '***'), text);
}

/**
 * @param {string} name
 * @param {string} message
 * @returns {string} A workflow command whose message cannot start another one.
 */
export function workflowCommand(name, message) {
  const data = message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  return `::${name}::${data}`;
}

/**
 * @param {string} text Output of another program.
 * @returns {string} The text, with workflow commands turned off around it.
 */
export function quoted(text) {
  const token = randomUUID();
  return `::stop-commands::${token}\n${text.replace(/\n$/, '')}\n::${token}::`;
}

/**
 * Append outputs to the file of `GITHUB_OUTPUT`, each with its own random
 * delimiter.
 *
 * @param {string | undefined} file
 * @param {Record<string, string>} outputs
 */
export function writeOutputs(file, outputs) {
  if (!file) return;
  for (const [name, value] of Object.entries(outputs)) {
    const delimiter = `ghadelimiter_${randomUUID()}`;
    if (value.includes(delimiter)) throw new Error(`Output "${name}" holds its delimiter.`);
    appendFileSync(file, `${name}<<${delimiter}\n${value}\n${delimiter}\n`);
  }
}
