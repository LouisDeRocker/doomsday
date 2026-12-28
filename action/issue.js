import { whenTitle } from '../src/reporters/words.js';
import { renderMarkdown } from '../src/reporters/markdown.js';

const LABEL = 'doomsday';

/** Keep one open issue in line with the latest result: open it, update it or close it. */
export async function syncIssue(result, { within, api, repository, token }) {
  const call = async (method, path, body) => {
    const response = await fetch(`${api}/repos/${repository}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) {
      const hint = response.status === 403 ? ' Does the job have "permissions: issues: write"?' : '';
      throw new Error(`GitHub said ${response.status} to ${method} ${path}.${hint}`);
    }
    return response.json();
  };

  const urgent = result.doomsdays.filter((d) => d.start - result.now <= within);
  const [open] = await call('GET', `/issues?state=open&labels=${LABEL}&per_page=1`);
  if (urgent.length) {
    const title = `Tests will break: ${whenTitle(urgent[0], result)}`;
    const body = renderMarkdown({ ...result, doomsdays: urgent });
    if (open) {
      await call('PATCH', `/issues/${open.number}`, { title, body });
      return { action: 'updated', number: open.number };
    }
    const created = await call('POST', '/issues', { title, body, labels: [LABEL] });
    return { action: 'opened', number: created.number };
  }
  // An unfinished scan is no proof that the problem is gone.
  if (open && result.complete) {
    await call('POST', `/issues/${open.number}/comments`, { body: 'The latest check passes on every date in range. Closing.' });
    await call('PATCH', `/issues/${open.number}`, { state: 'closed' });
    return { action: 'closed', number: open.number };
  }
  return { action: 'none' };
}
