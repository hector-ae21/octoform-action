import { cell, code } from './markdown.js';
import { meaning } from './outputs.js';

/** @typedef {import('../types/index.js').Change} Change */
/** @typedef {import('../types/index.js').Command} Command */
/** @typedef {import('../types/index.js').Counts} Counts */
/** @typedef {import('../types/index.js').OctoformDocument} OctoformDocument */
/** @typedef {import('../types/index.js').Problem} Problem */
/** @typedef {import('../types/index.js').Report} Report */
/** @typedef {import('../types/index.js').Section} Section */
/** @typedef {import('../types/index.js').Table} Table */

/** The most characters of a pull request comment. */
export const COMMENT_LIMIT = 65536;

/** The most bytes of a job summary. */
export const SUMMARY_LIMIT = 1024 * 1024;

const ORGANIZATION = '(organization)';
const LISTED_WARNINGS = 10;

/** @param {number} count @param {string} noun */
const counted = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** @param {Change} change */
const repository = (change) => (change.repo ? cell(change.repo) : ORGANIZATION);

/** @param {unknown} value */
function shown(value) {
  if (value === undefined) return 'not read';
  return cell(typeof value === 'string' && value !== '' ? value : JSON.stringify(value));
}

/**
 * A table of changes, with a column for warnings when any of them has one.
 *
 * @param {string} caption
 * @param {string[]} columns
 * @param {Change[]} changes
 * @param {(change: Change) => string[]} row
 * @returns {Table[]}
 */
function changeTable(caption, columns, changes, row) {
  const warned = changes.some((change) => change.warning);
  return table(
    caption,
    warned ? [...columns, 'Warning'] : columns,
    changes.map((change) => [
      ...row(change),
      ...(warned ? [change.warning ? cell(change.warning, 500) : ''] : []),
    ]),
  );
}

/**
 * @param {Problem[]} warnings
 * @returns {string[]} A short list of them as one note, or nothing.
 */
function warningList(warnings) {
  if (warnings.length === 0) return [];
  const lines = warnings.slice(0, LISTED_WARNINGS).map(({ message }) => `- ${code(message, 300)}`);
  const left = warnings.length - lines.length;
  if (left > 0) lines.push(`- ${counted(left, 'more warning')} not listed.`);
  return [`**Warnings**\n\n${lines.join('\n')}`];
}

/**
 * @param {string} caption
 * @param {string[]} columns
 * @param {string[][]} rows
 * @returns {Table[]}
 */
function table(caption, columns, rows) {
  return rows.length > 0 ? [{ caption, columns, rows }] : [];
}

/**
 * @param {NonNullable<OctoformDocument['owners']>[number]} entry
 * @param {Counts} counts
 * @returns {Section}
 */
function ownerSection({ owner, result = {}, error, warnings = [] }, counts) {
  const changes = [...(result.changes ?? [])].sort(
    (a, b) => Number(b.risk === 'destructive') - Number(a.risk === 'destructive'),
  );
  const blocked = result.blocked ?? [];
  const findings = result.findings ?? [];
  const errors = [
    ...(error ? [['(owner)', cell(error.message, 500)]] : []),
    ...(result.errors ?? []).map((held) => [cell(held.repo), cell(held.message, 500)]),
  ];
  counts.changes += changes.length + findings.length;
  counts.destructive += changes.filter((change) => change.risk === 'destructive').length;
  counts.blocked += blocked.length + (result.unchecked ? 1 : 0);
  counts.errors += errors.length;

  const tables = [
    ...changeTable('Changes', ['Repository', 'Key', 'From', 'To', 'Risk'], changes, (change) => [
      repository(change),
      cell(change.key),
      shown(change.from),
      shown(change.to),
      change.risk === 'destructive' ? '**destructive**' : cell(change.risk),
    ]),
    ...table(
      'Findings',
      ['Repository', 'Code', 'Message'],
      findings.map((found) => [cell(found.repository), cell(found.code), cell(found.message, 500)]),
    ),
    ...changeTable('Blocked', ['Repository', 'Key', 'Reason'], blocked, (change) => [
      repository(change),
      cell(change.key),
      cell(change.blocked ?? '', 500),
    ]),
    ...table('Errors', ['Repository', 'Message'], errors),
  ];
  const notes = result.unchecked ? ['The recorded types could not be checked.'] : [];
  if (tables.length === 0 && notes.length === 0) notes.push('Nothing to change.');
  notes.push(...warningList(warnings));
  return { heading: `Owner ${code(owner)}`, notes, tables };
}

/**
 * Everything to say about one run.
 *
 * @param {object} options
 * @param {Command} options.command
 * @param {string} options.config
 * @param {string} options.version
 * @param {number} options.exitCode
 * @param {OctoformDocument} [options.document] Absent when Octoform wrote none.
 * @returns {Report}
 */
export function buildReport({ command, config, version, exitCode, document }) {
  const counts = { changes: 0, destructive: 0, blocked: 0, errors: 0 };
  const sections = (document?.owners ?? []).map((entry) => ownerSection(entry, counts));

  const owners = document?.result?.owners ?? [];
  if (command === 'validate' && owners.length > 0) {
    sections.push({
      heading: 'Configuration',
      notes: ['The configuration is valid.'],
      tables: table(
        'Owners',
        ['Owner', 'Types', 'Repositories'],
        owners.map(({ owner, types, repos }) => [cell(owner), cell(types), cell(repos)]),
      ),
    });
  }

  const warnings = warningList(document?.warnings ?? []);
  if (warnings.length > 0) sections.unshift({ heading: 'Run', notes: warnings, tables: [] });

  const failure =
    document?.error?.message ?? (document ? undefined : 'Octoform did not write a JSON result.');
  if (failure !== undefined) {
    counts.errors += 1;
    sections.unshift({
      heading: 'Error',
      notes: [],
      tables: table('Errors', ['Message'], [[cell(failure, 2000)]]),
    });
  }

  const totals = {
    plan: `${counted(counts.changes, 'change')} (${counts.destructive} destructive), ${counts.blocked} blocked, ${counted(counts.errors, 'error')}`,
    audit: `${counted(counts.changes, 'finding')}, ${counted(counts.blocked, 'owner')} not fully checked, ${counted(counts.errors, 'error')}`,
    validate: `${counted(owners.length, 'owner')}, ${counted(counts.errors, 'error')}`,
  }[command];

  const header = [
    `### Octoform ${command}`,
    '',
    `Command ${code(command)}, configuration ${code(config)}, version ${code(version)}.`,
    '',
    `**Totals:** ${totals}. Exit status ${exitCode}: ${meaning(exitCode)}.`,
  ];
  if (exitCode === 0 && isQuiet(counts, exitCode)) header.push('', 'There is nothing to change.');
  return { header, sections, counts };
}

/**
 * Whether a run found nothing that needs attention.
 *
 * @param {Counts} counts
 * @param {number} exitCode
 * @returns {boolean}
 */
export function isQuiet({ changes, blocked, errors }, exitCode) {
  return exitCode === 0 && changes + blocked + errors === 0;
}

/**
 * The report as Markdown within a size. It is cut between table rows, and says
 * how many rows are left out.
 *
 * @param {Report} report
 * @param {object} options
 * @param {number} options.limit
 * @param {(text: string) => number} options.measure
 * @param {string} options.pointer Where the reader finds the rows left out.
 * @returns {string}
 */
export function render({ header, sections }, { limit, measure, pointer }) {
  /** @param {number} left */
  const note = (left) =>
    `\n${counted(left, 'row')} ${left === 1 ? 'is' : 'are'} left out to stay within the size limit. ${pointer}\n`;
  let text = `${header.join('\n')}\n`;
  let left = sections
    .flatMap((section) => section.tables)
    .reduce((sum, { rows }) => sum + rows.length, 0);
  const room = limit - measure(note(left));
  let size = measure(text);

  /** @param {string} chunk */
  const add = (chunk) => {
    const next = size + measure(chunk);
    if (next > room) return false;
    text += chunk;
    size = next;
    return true;
  };

  for (const { heading, notes, tables } of sections) {
    let pending = `\n#### ${heading}\n${notes.map((line) => `\n${line}\n`).join('')}`;
    for (const { caption, columns, rows } of tables) {
      pending += `\n**${caption}**\n\n| ${columns.join(' | ')} |\n|${' --- |'.repeat(columns.length)}\n`;
      for (const row of rows) {
        if (!add(`${pending}| ${row.join(' | ')} |\n`)) return text + note(left);
        pending = '';
        left -= 1;
      }
    }
    if (pending && !add(pending)) return left > 0 ? text + note(left) : text;
  }
  return text;
}
