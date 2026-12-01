import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

test('one worker can relay chat for two owners after separate origin approval', async () => {
  const code = await readFile(new URL('../apps/extension/worker.js', import.meta.url), 'utf8');
  const approved = new Set(['https://first.example/*']);
  const calls = [];
  let onMessage;
  runInNewContext(code, {
    URL, AbortSignal,
    chrome: {
      permissions: { contains: async ({ origins: [origin] }) => approved.has(origin) },
      runtime: { onMessage: { addListener: listener => { onMessage = listener; } } },
    },
    fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push([url.origin, body]);
      assert.equal(url.pathname, '/api/chat');
      assert.equal(init.credentials, 'omit');
      return Response.json({ answer: 'See the README.', activeProject: body.activeProject, sources: [] });
    },
  });
  const ask = (owner, project) => new Promise(resolve => onMessage({
    type: 'folio-chat', origin: `https://${owner}.example`, question: 'How do I run it?', activeProject: project,
  }, { url: `https://github.com/${owner}/${project}` }, resolve));
  assert.equal((await ask('first', 'demo-one')).activeProject, 'demo-one');
  assert.match((await ask('second', 'demo-two')).error, /Allow second.example/);
  assert.equal(calls.length, 1);
  approved.add('https://second.example/*');
  assert.equal((await ask('second', 'demo-two')).activeProject, 'demo-two');
  assert.deepEqual(calls.map(([origin, body]) => [origin, body.activeProject]),
    [['https://first.example', 'demo-one'], ['https://second.example', 'demo-two']]);
});
