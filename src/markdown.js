const UNSAFE = /[\p{Cc}\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]+/gu;

/**
 * A value from outside as a code span, in which nothing renders, links or
 * notifies.
 *
 * @param {unknown} value
 * @param {number} [limit] The most characters of the value that are kept.
 * @returns {string}
 */
export function code(value, limit = 200) {
  const characters = Array.from(String(value).replace(UNSAFE, ' '));
  const kept =
    characters.length > limit ? `${characters.slice(0, limit).join('')}...` : characters.join('');
  const text = kept || '""';
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const spaced = text.startsWith(' ') && text.endsWith(' ') && text.trim() !== '';
  const pad = text.startsWith('`') || text.endsWith('`') || spaced ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

/**
 * A code span for a table cell, where a pipe ends the cell even inside code.
 * A backslash before a pipe is kept apart from the one that escapes it.
 *
 * @param {unknown} value
 * @param {number} [limit]
 * @returns {string}
 */
export function cell(value, limit) {
  return code(value, limit)
    .replace(/\\(?=\|)/g, '\\\u200b')
    .replaceAll('|', '\\|');
}
