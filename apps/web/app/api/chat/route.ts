import { getSearch } from '../../../lib/index';
import { createInference } from '../../../lib/inference.mjs';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const sizeLimit = 4096;
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: 'Question required.' }, { status: 400 });
  const chunks: Uint8Array[] = [];
  let size = 0;
  let body;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > sizeLimit) return Response.json({ error: 'Question too large.' }, { status: 413 });
      chunks.push(value);
    }
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return Response.json({ error: 'Invalid JSON.' }, { status: 400 });
  } finally {
    await reader.cancel();
  }
  const { question, scope, previousQuestion, activeProject } = body ?? {};
  if (typeof question !== 'string' || !question.trim() || question.length > 500 ||
      [scope, activeProject].some(value => value != null && (typeof value !== 'string' || !/^[\w.-]{1,100}$/.test(value))) ||
      (previousQuestion != null && (typeof previousQuestion !== 'string' || previousQuestion.length > 500))) {
    return Response.json({ error: 'Invalid question or repository scope.' }, { status: 400 });
  }
  try {
    const answer = await getSearch();
    const { hasEvidence, modelEvidence = undefined, commonQuestion = undefined, ...evidence } = answer(question, scope, previousQuestion, activeProject);
    const summarize = createInference();
    const visitor = request.headers.get('x-vercel-forwarded-for') ?? 'unknown';
    const result = summarize && hasEvidence
      ? await summarize(commonQuestion ?? question, evidence, visitor, modelEvidence, Boolean(commonQuestion))
      : evidence;
    const mode = 'answerMode' in result ? String(result.answerMode) : 'retrieval';
    const headers = new Headers({ 'X-Folio-Answer-Mode': mode });
    if ('inferenceStatus' in result) headers.set('X-Folio-Inference-Status', String(result.inferenceStatus));
    return Response.json(result, { headers });
  } catch {
    return Response.json({ error: 'The project index is unavailable. Please try again shortly.' }, { status: 503 });
  }
}
