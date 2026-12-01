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
  for (const response of [Response.json({ result: [0] }), new Response('', { status: 503 })]) {
    let calls = 0;
    const infer = createInference(config, async () => { calls++; return response; });
    const result = await infer('How to install?', evidence);
    assert.equal(result.answer, evidence.answer);
    assert.match(result.inferenceStatus, /^(reservation|redis)-unavailable$/);
    assert.equal(calls, 1);
  }
});
test('reserves funds first, then preserves evidence links on a successful model response', async () => {
  const calls = [];
  const infer = createInference(config, async (url, init) => {
    calls.push([String(url), JSON.parse(init.body)]);
    return calls.length === 1
      ? Response.json({ result: [1] })
      : Response.json({ choices: [{ message: { content: 'Run pip.' } }] });
  });
  assert.deepEqual(await infer('How to install?', evidence), { ...evidence, answer: 'Run pip.', answerMode: 'generated' });
  assert.equal(calls[0][1][0], 'EVAL');
  assert.equal(calls[1][1].max_tokens, 300);
});

test('common answers are cached across visitors and invalidated by changed evidence or citations', async () => {
  const values = new Map();
  let generations = 0;
  const infer = createInference(config, async (url, init) => {
    const body = JSON.parse(init.body);
    if (String(url).startsWith('https://router.huggingface.co/')) {
      generations++;
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Run pip.' } }] });
    }
    if (body[0] === 'SET') {
      values.set(body[1], body[2]);
      assert.deepEqual(body.slice(3), ['EX', 86400]);
      return Response.json({ result: 'OK' });
    }
    assert.equal(body[0], 'EVAL');
    assert.equal(body[2], 5);
    const cached = values.get(body[6]);
    return Response.json({ result: cached ? [2, cached] : [1] });
  });
  const question = 'How do I install this project?';
  const cited = { ...evidence, activeProject: 'demo' };
  await infer(question, cited, 'visitor1', 'first revision', true);
  const cached = await infer(question, cited, 'visitor2', 'first revision', true);
  assert.equal(cached.answer, 'Run pip.');
  assert.equal(cached.answerMode, 'cache');
  assert.equal(generations, 1);
  await infer(question, cited, 'visitor2', 'second revision', true);
  assert.equal(generations, 2);
  await infer(question, { ...cited, sources: [{ url: 'https://github.com/example/demo/blob/new/README.md' }] }, 'visitor2', 'second revision', true);
  assert.equal(generations, 3);
});
