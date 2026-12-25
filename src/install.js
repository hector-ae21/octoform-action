import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join, resolve } from 'node:path';

import { quoted, redact } from './outputs.js';
import { childEnv } from './process.js';

/** @typedef {import('../types/index.js').Env} Env */
/** @typedef {import('../types/index.js').Execute} Execute */

const PACKAGE = '@hector21/octoform';
const REGISTRY = 'https://registry.npmjs.org/';
const PROVENANCE = 'https://slsa.dev/provenance/';
const REGISTRY_FLAGS = [`--registry=${REGISTRY}`, `--@hector21:registry=${REGISTRY}`];

/** Octoform could not be installed or verified. */
export class InstallError extends Error {}

/**
 * How to start npm without a shell. On Windows `npm` is a batch file, so its
 * JavaScript entry point is run with Node instead.
 *
 * @param {Env} env
 * @param {NodeJS.Platform} [platform]
 * @param {string} [node]
 * @returns {{ file: string, args: string[] }}
 */
export function npmCommand(env, platform = process.platform, node = process.execPath) {
  if (platform !== 'win32') return { file: 'npm', args: [] };
  const path = Object.entries(env).find(([name]) => name.toUpperCase() === 'PATH')?.[1] ?? '';
  const cli = [...path.split(delimiter).filter(Boolean), dirname(node)]
    .map((folder) => join(folder, 'node_modules', 'npm', 'bin', 'npm-cli.js'))
    .find((candidate) => existsSync(candidate));
  if (!cli) throw new InstallError('npm was not found on this runner.');
  return { file: node, args: [cli] };
}

/**
 * @param {string} attestations The `dist.attestations` of a version, as JSON.
 * @returns {boolean}
 */
function hasProvenance(attestations) {
  try {
    return JSON.parse(attestations).provenance.predicateType.startsWith(PROVENANCE);
  } catch {
    return false;
  }
}

/**
 * Install one exact version into its own folder and, unless turned off, verify
 * it. `npm audit signatures` checks the registry signatures of everything
 * installed and every attestation the registry holds. The package itself must
 * also have a provenance attestation listed in `dist.attestations`.
 *
 * @param {object} options
 * @param {string} options.version
 * @param {string} options.tempDir
 * @param {boolean} options.verify
 * @param {Env} options.env
 * @param {Execute} options.execute
 * @param {(text: string) => void} options.log
 * @param {string[]} [options.secrets]
 * @returns {Promise<string>} The path of the executable of the package.
 */
export async function install({ version, tempDir, verify, env, execute, log, secrets = [] }) {
  const prefix = join(tempDir, `octoform-${version}`);
  await rm(prefix, { recursive: true, force: true });
  await mkdir(prefix, { recursive: true });
  await writeFile(join(prefix, 'package.json'), '{ "private": true }\n');

  const npm = npmCommand(env);
  /** @param {string[]} args @param {string} failure */
  const run = async (args, failure) => {
    const done = await execute(npm.file, [...npm.args, ...args, ...REGISTRY_FLAGS], {
      cwd: prefix,
      env: childEnv(env),
    });
    log(quoted(redact(`${done.stdout}${done.stderr}`, secrets)));
    if (done.status !== 0) throw new InstallError(failure);
    return done.stdout;
  };

  await run(
    [
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--global=false',
      '--prefix',
      prefix,
      `${PACKAGE}@${version}`,
    ],
    `Could not install ${PACKAGE}@${version}.`,
  );
  if (verify) {
    await run(
      ['audit', 'signatures', '--prefix', prefix],
      `The registry signatures or provenance of ${PACKAGE}@${version} could not be verified.`,
    );
    const failure = `${PACKAGE}@${version} has no provenance attestation.`;
    const listed = await run(
      ['view', `${PACKAGE}@${version}`, 'dist.attestations', '--json'],
      failure,
    );
    if (!hasProvenance(listed)) throw new InstallError(failure);
  }

  const root = join(prefix, 'node_modules', ...PACKAGE.split('/'));
  const { bin } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  return resolve(root, typeof bin === 'string' ? bin : bin.octoform);
}
