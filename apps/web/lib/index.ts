import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createSearch } from './retrieve.mjs';

const MAX_BYTES = 3_000_000;
const CACHE_MS = 5 * 60 * 1000;
type Search = ReturnType<typeof createSearch>;
let cached: { expires: number; search: Promise<Search> } | undefined;

async function load() {
  const url = process.env.INDEX_URL;
  if (!url) return JSON.parse(await readFile(path.resolve(process.cwd(), '../../data/index.json'), 'utf8'));
  const endpoint = new URL(url);
  if (endpoint.origin !== 'https://raw.githubusercontent.com') throw new Error('INDEX_URL must use raw.githubusercontent.com');
  // Raw GitHub also serves this branch via the short ref used in our setup guide.
  endpoint.pathname = endpoint.pathname.replace(/^(\/[^/]+\/[^/]+)\/refs\/heads\/data\/index\.json$/, '$1/data/index.json');
  // Rotate the CDN cache key alongside the in-process cache.
  endpoint.searchParams.set('folio_refresh', String(Math.floor(Date.now() / CACHE_MS)));
  const response = await fetch(endpoint, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok || !response.body) throw new Error('Index unavailable');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) throw new Error('Index exceeds size limit');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function getSearch() {
  if (cached && cached.expires > Date.now()) return cached.search;
  const entry = { expires: Date.now() + CACHE_MS, search: Promise.resolve().then(async () => {
    const index = await load();
    if (index.version !== 1 || !Array.isArray(index.projects)) throw new Error('Invalid index');
    return createSearch(index);
  }) };
  cached = entry;
  entry.search.catch(() => { if (cached === entry) cached = undefined; });
  return entry.search;
}
