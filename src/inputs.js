import { DEFAULT_VERSION } from './version.js';

/** @typedef {import('../types/index.js').Inputs} Inputs */
/** @typedef {import('../types/index.js').Env} Env */

const COMMANDS = /** @type {const} */ (['plan', 'audit', 'validate']);
const FAIL_ON = /** @type {const} */ (['error', 'blocked', 'changes']);
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const LOGIN = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const REPOSITORY = /^(?:[A-Za-z0-9_][A-Za-z0-9_-]*\/)?[A-Za-z0-9_.][A-Za-z0-9_.-]*$/;
const CONTROL = /\p{Cc}/u;

/** An input the action does not accept. */
export class InputError extends Error {}

/**
 * The raw value of an input, as the runner passes it, without surrounding space.
 *
 * @param {Env} env
 * @param {string} name
 * @returns {string}
 */
export function input(env, name) {
  return (env[`INPUT_${name.toUpperCase()}`] ?? '').trim();
}

/**
 * A value that goes to a command line, which must not read as an option.
 *
 * @param {string} name
 * @param {string} value
 * @returns {string}
 */
function argument(name, value) {
  if (value.startsWith('-')) throw new InputError(`Input "${name}" must not start with "-".`);
  if (CONTROL.test(value)) {
    throw new InputError(`Input "${name}" must be one line without control characters.`);
  }
  return value;
}

/**
 * @template {string} T
 * @param {string} name
 * @param {string} value
 * @param {readonly T[]} choices
 * @returns {T}
 */
function choice(name, value, choices) {
  const found = choices.find((entry) => entry === value);
  if (found === undefined) {
    throw new InputError(`Input "${name}" must be one of: ${choices.join(', ')}.`);
  }
  return found;
}

/**
 * @param {Env} env
 * @param {string} name
 * @returns {boolean}
 */
function flag(env, name) {
  return choice(name, input(env, name) || 'true', ['true', 'false']) === 'true';
}

/**
 * @param {Env} env
 * @param {string} name
 * @returns {string}
 */
function secret(env, name) {
  const value = input(env, name);
  if (/\s/.test(value)) throw new InputError(`Input "${name}" must not contain spaces or lines.`);
  return value;
}

/**
 * Read and validate every input.
 *
 * @param {Env} env
 * @returns {Inputs}
 * @throws InputError when a value is not accepted.
 */
export function readInputs(env) {
  const command = choice('command', input(env, 'command') || 'plan', COMMANDS);
  const version = input(env, 'version') || DEFAULT_VERSION;
  if (!VERSION.test(version)) {
    throw new InputError('Input "version" must be an exact MAJOR.MINOR.PATCH version.');
  }
  const owners = input(env, 'owner')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!owners.every((owner) => LOGIN.test(owner))) {
    throw new InputError('Input "owner" must hold one account login per line.');
  }
  const repo = input(env, 'repo');
  if (repo && !REPOSITORY.test(repo)) {
    throw new InputError('Input "repo" must be a repository name, or "owner/name".');
  }
  const type = argument('type', input(env, 'type'));
  const out = argument('out', input(env, 'out'));

  /** @type {Array<[string, boolean, string[]]>} */
  const narrowed = [
    ['owner', owners.length > 0, ['plan', 'audit']],
    ['repo', repo !== '', ['plan', 'audit']],
    ['type', type !== '', ['plan']],
    ['out', out !== '', ['plan']],
  ];
  for (const [name, given, commands] of narrowed) {
    if (given && !commands.includes(command)) {
      throw new InputError(`Input "${name}" is not used by the command "${command}".`);
    }
  }

  return {
    command,
    config: argument('config', input(env, 'config') || 'octoform.yml'),
    version,
    token: secret(env, 'token'),
    owners,
    repo,
    type,
    out,
    comment: flag(env, 'comment'),
    commentToken: secret(env, 'comment-token'),
    failOn: choice('fail-on', input(env, 'fail-on') || 'error', FAIL_ON),
    workingDirectory: argument('working-directory', input(env, 'working-directory') || '.'),
    verify: flag(env, 'verify'),
  };
}
