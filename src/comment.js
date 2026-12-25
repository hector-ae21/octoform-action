import { createHash } from 'node:crypto';

const API_VERSION = '2026-03-10';

/** An answer of the GitHub API that is not a success. */
export class ApiError extends Error {
  /** @param {number} status @param {string} method */
  constructor(status, method) {
    super(`GitHub answered ${status} to ${method} of a comment.`);
    this.status = status;
  }
}

/**
 * The hidden line that identifies the comment of one command, configuration and
 * narrowing, so that runs that differ in any of them keep separate comments.
 *
 * @param {string} command
 * @param {string} config The path of the configuration within the repository.
 * @param {object} [narrowing]
 * @param {string[]} [narrowing.owners] In any order.
 * @param {string} [narrowing.repo]
 * @param {string} [narrowing.type]
 * @returns {string}
 */
export function marker(command, config, { owners = [], repo = '', type = '' } = {}) {
  const identity = JSON.stringify([config, [...owners].sort(), repo, type]);
  const hash = createHash('sha256').update(identity).digest('hex').slice(0, 12);
  return `<!-- octoform-action:${command}:${hash} -->`;
}

/**
 * Keep one comment of a pull request up to date.
 *
 * @param {object} options
 * @param {string} options.apiUrl
 * @param {string} options.repository `owner/name`.
 * @param {number} options.number The pull request.
 * @param {string} options.token
 * @param {string} options.marker
 * @param {string} options.body Without the marker.
 * @param {boolean} options.quiet Nothing to report, so no comment is created.
 * @param {typeof fetch} options.fetch
 * @returns {Promise<'created' | 'updated' | 'skipped' | 'forbidden'>}
 */
export async function upsertComment(options) {
  const { apiUrl, repository, number, token, quiet } = options;
  const base = `${apiUrl.replace(/\/+$/, '')}/`;
  const body = `${options.marker}\n${options.body}`;

  /** @param {string} url @param {string} [method] @param {object} [payload] */
  const request = async (url, method = 'GET', payload) => {
    const response = await options.fetch(url, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'user-agent': 'octoform-action',
        'x-github-api-version': API_VERSION,
        ...(payload ? { 'content-type': 'application/json' } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    if (!response.ok) throw new ApiError(response.status, method);
    return response;
  };

  /** An installation token has no user, and then only bot comments match. */
  const login = async () => {
    try {
      return (await (await request(`${base}user`)).json()).login;
    } catch (error) {
      if (error instanceof ApiError) return undefined;
      throw error;
    }
  };

  const existing = async () => {
    const own = await login();
    let fallback;
    /** @type {string | undefined} */
    let url = `${base}repos/${repository}/issues/${number}/comments?per_page=100`;
    while (url) {
      const response = await request(url);
      for (const comment of await response.json()) {
        if (!comment.body?.startsWith(options.marker)) continue;
        if (own && comment.user?.login === own) return comment;
        if (comment.user?.type === 'Bot') fallback ??= comment;
      }
      const next = /<([^>]*)>;\s*rel="next"/.exec(response.headers.get('link') ?? '')?.[1];
      url = next?.startsWith(base) ? next : undefined;
    }
    return fallback;
  };

  try {
    const found = await existing();
    if (found) {
      await request(`${base}repos/${repository}/issues/comments/${found.id}`, 'PATCH', { body });
      return 'updated';
    }
    if (quiet) return 'skipped';
    await request(`${base}repos/${repository}/issues/${number}/comments`, 'POST', { body });
    return 'created';
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
      return 'forbidden';
    }
    throw error;
  }
}
