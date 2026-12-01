import assert from 'node:assert/strict';
import test from 'node:test';
import { createInference } from '../apps/web/lib/inference.mjs';

const config = {
  HF_TOKEN: 'example', HF_MODEL: 'example:test', UPSTASH_REDIS_REST_URL: 'https://redis.example',
  UPSTASH_REDIS_REST_TOKEN: 'example', FOLIO_TOTAL_BUDGET_MICRO_USD: '500',
  FOLIO_REQUEST_RESERVE_MICRO_USD: '25',
};
const evidence = { answer: 'Install with pip.', sources: [{ url: 'https://github.com/example/demo', label: 'demo' }] };

test('makes no model call if the budget is denied or Redis is unavailable', async () => {
  for (const response of [Response.json({ result: 0 }), new Response('', { status: 503 })]) {
    let calls = 0;
    const infer = createInference(config, async () => { calls++; return response; });
    assert.deepEqual(await infer('How to install?', evidence), evidence);
    assert.equal(calls, 1);
  }
});
test('reserves funds first, then preserves evidence links on a successful model response', async () => {
  const calls = [];
  const infer = createInference(config, async (url, init) => {
    calls.push([String(url), JSON.parse(init.body)]);
    return calls.length === 1
      ? Response.json({ result: 1 })
      : Response.json({ choices: [{ message: { content: 'Run pip.' } }] });
  });
  assert.deepEqual(await infer('How to install?', evidence), { ...evidence, answer: 'Run pip.' });
  assert.equal(calls[0][1][0], 'EVAL');
  assert.equal(calls[1][1].max_tokens, 300);
});
