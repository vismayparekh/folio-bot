import assert from 'node:assert/strict';
import test from 'node:test';
import { createSearch } from '../apps/web/lib/retrieve.mjs';

const owner = 'https://github.com/example';
const index = {
  projects: [
    {
      repo: 'invoice-api', url: `${owner}/invoice-api`, summary: 'An invoice service', stack: ['Python'],
      chunks: [{ heading: 'Installation', text: 'Install dependencies with pip and run the FastAPI server.', url: `${owner}/invoice-api/blob/main/README.md#installation` }],
    },
    {
      repo: 'invoice-ui', url: `${owner}/invoice-ui`, summary: 'An invoice interface', stack: ['TypeScript'],
      chunks: [{ heading: 'Installation', text: 'Install dependencies with npm.', url: `${owner}/invoice-ui/blob/main/README.md#installation` }],
    },
  ],
};
const answer = createSearch(index);

test('lists projects matching the requested language with repository sources', () => {
  assert.deepEqual(answer('Which projects use Python?').sources.map(source => source.url), [`${owner}/invoice-api`]);
});
test('scopes a setup question and links to the matching README heading', () => {
  const result = answer('How do I install it?', 'invoice-api', 'What is invoice-api?');
  assert.match(result.answer, /pip/);
  assert.doesNotMatch(result.answer, /npm/);
  assert.equal(result.sources[0].url, `${owner}/invoice-api/blob/main/README.md#installation`);
});
test('does not invent an answer or leak cross-repository matches for unknown scope', () => {
  assert.match(answer('teleportation').answer, /couldn’t find/);
  assert.deepEqual(answer('Installation', 'unknown').sources, []);
});

test('keeps a multi-turn summary and setup on the most recent project', () => {
  const first = answer('What is invoice-api?');
  assert.equal(first.activeProject, 'invoice-api');
  assert.match(first.answer, /An invoice service/);
  const second = answer('Give me summary', undefined, 'What is invoice-api?', first.activeProject);
  assert.equal(second.activeProject, 'invoice-api');
  assert.ok(second.sources.every(source => source.url.includes('/invoice-api')));
  const third = answer('How do I run it?', undefined, 'Give me summary', second.activeProject);
  assert.match(third.answer, /pip/);
  assert.equal(third.sources[0].url, `${owner}/invoice-api/blob/main/README.md#installation`);
  assert.equal(answer('What is invoice-ui?', undefined, 'How do I run it?', third.activeProject).activeProject, 'invoice-ui');
  assert.equal(answer('Which projects use Python?', undefined, '', 'invoice-api').activeProject, null);
});

test('asks for a project when the first question is an unscoped summary', () => {
  assert.match(answer('Give me a summary').answer, /Which project/);
});

test('keeps a repository README scoped when someone asks about a different repo', () => {
  const result = answer('What is invoice-ui?', 'invoice-api');
  assert.equal(result.activeProject, 'invoice-api');
  assert.ok(result.sources.every(source => source.url.includes('/invoice-api')));
  assert.equal(result.hasEvidence, false);
});

test('builds an overview from code and answers implementation questions with line citations', () => {
  const url = `${owner}/code-only`;
  const revision = 'a'.repeat(40);
  const path = 'src/routes.ts';
  const fileURL = `${url}/blob/${revision}/${path}`;
  const code = 'router.post("/invoices", validateInvoice, createInvoice);';
  const search = createSearch({ projects: [{
    repo: 'code-only', url, summary: '', stack: ['TypeScript'],
    coverage: { files: [{ url: fileURL, path, kind: 'source' }], eligible_files: 5, tree_complete: true, top_directories: ['src'] },
    chunks: [{ heading: path, path, kind: 'source', text: code, url: fileURL + '#L5-L5' }],
  }] });
  const overview = search('What is code-only?');
  assert.equal(overview.hasEvidence, true);
  assert.equal(overview.coverage.indexedFiles, 1);
  assert.match(overview.modelEvidence, /validateInvoice/);
  const detail = search('How does the invoices route work?', undefined, '', overview.activeProject);
  assert.match(detail.answer, /createInvoice/);
  assert.equal(detail.sources[0].url, fileURL + '#L5-L5');
});

test('routes golden portfolio questions without inference and recognizes safe shared intents', async () => {
  const { readFile } = await import('node:fs/promises');
  const golden = JSON.parse(await readFile(new URL('../evals/common-questions.json', import.meta.url)));
  for (const project of index.projects) {
    for (const { question, intent } of golden.project) {
      const result = answer(question.replace('{repo}', project.repo), undefined, '', project.repo);
      assert.equal(result.commonQuestion ?? null, intent, question);
      if (intent) {
        assert.equal(result.activeProject, project.repo, question);
        assert.ok(result.sources.every(source => source.url.includes('/' + project.repo)), question);
      }
    }
  }
  for (const { question, expected } of golden.portfolio) {
    const result = answer(question, undefined, '', 'invoice-api');
    assert.equal(result.hasEvidence, false, question);
    assert.equal(result.sources.length, expected === 'language-filter' ? 1 : 2, question);
  }
});


test('does not answer an unrelated question from a dependency name prefix', () => {
  const url = `${owner}/dependency-demo`;
  const search = createSearch({ projects: [{
    repo: 'dependency-demo', url, summary: '', stack: [],
    chunks: [{ heading: 'requirements.txt', path: 'requirements.txt',
      kind: 'manifest', text: 'marshmallow==3.26.0', url: url + '/blob/main/requirements.txt' }],
  }] });
  const result = search('What is the population of Mars?');
  assert.equal(result.hasEvidence, false);
  assert.deepEqual(result.sources, []);
});

test('a pasted GitHub repository URL gets a plain project overview and shares the overview cache key', () => {
  const result = answer(`${owner}/invoice-api?tab=readme-ov-file`);
  assert.equal(result.activeProject, 'invoice-api');
  assert.equal(result.answer, 'An invoice service.');
  assert.equal(result.commonQuestion, answer('Give me a summary', undefined, '', 'invoice-api').commonQuestion);
  assert.equal(answer('https://github.com/other/invoice-api').hasEvidence, false);
  assert.equal(answer(`${owner}/invoice-ui`, 'invoice-api').activeProject, 'invoice-api');
});

test('a quiz repo with no description gets a plain overview grounded in real route declarations', () => {
  const url = `${owner}/learning-demo`;
  const path = 'feature/urls.py';
  const sourceURL = url + '/blob/main/' + path + '#L1-L10';
  const search = createSearch({ projects: [{
    repo: 'learning-demo', url, summary: '', stack: [],
    chunks: [{
      path, heading: path, kind: 'source', url: sourceURL,
      text: ['teacher_dashboard', 'student_dashboard', 'create_quiz', 'take_quiz', 'show_results']
        .map(name => `    path("${name}/", views.${name}, name="${name}"),`).join('\n'),
    }],
  }] });
  const result = search(url);
  assert.match(result.answer, /web app for running quizzes/);
  assert.match(result.answer, /teachers and students/);
  assert.match(result.answer, /view results/);
  assert.match(result.modelEvidence, /views.take_quiz/);
  assert.ok(result.sources.some(item => item.url === sourceURL));
});

test('prefers enforcement, submission models, and documented dependencies over generic matches', () => {
  const url = `${owner}/audit-demo`;
  const chunk = (path, text, heading = path, kind = 'source') =>
    ({ path, heading, text, kind, url: url + '/blob/main/' + path });
  const search = createSearch({ projects: [{
    repo: 'audit-demo', url, summary: '', stack: ['Python'],
    chunks: [
      chunk('templates/quiz.html', 'Show the quiz deadline and allow students to see it.'),
      chunk('quiz/views.py', 'def take_quiz(request):\n    if quiz.Deadline >= timezone.now():\n        grade_quiz()'),
      chunk('core/views.py', 'class FormListCreate(ListCreateAPIView):\n    queryset = Form.objects.all()', 'Form list'),
      chunk('core/views.py', 'class SubmissionListCreate(generics.ListCreateAPIView):\n    serializer_class = FormSubmissionSerializer', 'Submission handler'),
      chunk('core/models.py', 'class FormSubmission(models.Model):\n    data = models.JSONField()'),
      chunk('backend/settings.py', 'REST_FRAMEWORK = {"DEFAULT_AUTHENTICATION_CLASSES": ["TokenAuthentication"]}'),
      chunk('README.md', 'LangChain, Gemini, and Qdrant.', '🧰 Technologies Used', 'documentation'),
      chunk('requirements.txt', 'Example requirements', 'Requirements', 'manifest'),
    ],
  }] });
  const deadline = search('Can students take a quiz after its deadline?', 'audit-demo');
  assert.match(deadline.sources[0].url, /quiz\/views\.py$/);
  assert.match(deadline.modelEvidence, /if quiz\.Deadline/);
  assert.match(deadline.answer, /at or before the deadline/);
  assert.equal(deadline.hasEvidence, false);
  const followUp = search('Can students submit after the deadline?', undefined, '', 'audit-demo');
  assert.match(followUp.answer, /at or before the deadline/);
  assert.equal(followUp.hasEvidence, false);
  assert.match(followUp.sources[0].url, /quiz\/views\.py$/);
  const submission = search('how forms are savd and who can submit?', 'audit-demo');
  assert.match(submission.sources[0].label, /Submission handler/);
  assert.match(submission.modelEvidence, /class FormSubmission/);
  assert.match(submission.answer, /stored as JSON/);
  assert.match(submission.answer, /does not establish who is allowed/);
  assert.equal(submission.hasEvidence, false);
  assert.match(submission.modelEvidence, /DEFAULT_AUTHENTICATION_CLASSES/);
  const stack = search('What technologies does it use?', 'audit-demo');
  assert.match(stack.answer, /LangChain, Gemini, and Qdrant/);
  assert.match(stack.sources[1].url, /README\.md$/);
});

test('overviews prefer a root README over a nested document with a generic README heading', () => {
  const url = `${owner}/signing`;
  const result = createSearch({ projects: [{
    repo: 'signing', url, summary: 'Send data safely', stack: [], chunks: [
      { path: 'docs/index.rst', heading: 'README', text: '.. rst-class:: hidden\n\nDetailed setup and configuration instructions.', url: url + '/blob/main/docs/index.rst' },
      { path: 'README.md', heading: 'Signing', text: 'Cryptographically sign your data to detect tampering.', url: url + '/blob/main/README.md' },
    ],
  }] })(url);
  assert.match(result.answer, /Cryptographically sign/);
  assert.match(result.modelEvidence, /detect tampering/);
  assert.ok(result.sources.some(item => item.url.endsWith('/README.md')));
  assert.ok(!result.sources.some(item => item.url.endsWith('/docs/index.rst')));
});

test('reStructuredText introductions are readable when they are the only docs', () => {
  const url = `${owner}/signing`;
  const result = createSearch({ projects: [{
    repo: 'signing', url, summary: '', stack: [], chunks: [{
      path: 'README.rst', heading: 'README',
      text: '.. rst-class:: hide-header\n\nSigning\n=======\n\n.. image:: logo.svg\n    :align: center\n\nSign data to detect unwanted changes.',
      url: url + '/blob/main/README.rst',
    }],
  }] })(url);
  assert.equal(result.answer, 'Sign data to detect unwanted changes.');
  assert.doesNotMatch(result.modelEvidence, /rst-class|image::|:align:|=======/);
});

test('a scoped project overview recognizes an expanded README title after setup sections', () => {
  const url = `${owner}/ai-support-desk`;
  const readme = (heading, text, anchor) =>
    ({ path: 'README.md', heading, text, url: url + '/blob/main/README.md#' + anchor });
  const answer = createSearch({ projects: [{
    repo: 'ai-support-desk', url, summary: '', stack: ['Python'], chunks: [
      readme('Prerequisites', 'Install Python, Node.js, and Docker Desktop before beginning.', 'prerequisites'),
      readme('AI Support Desk + Smart Analytics (Zendesk-style)',
        'Users create support tickets. AI categorizes tickets and drafts replies. Admins can view ticket analytics.', 'ai-support-desk'),
    ],
  }] })('What does this project do?', 'ai-support-desk');

  assert.match(answer.answer, /categorizes tickets and drafts replies/);
  assert.match(answer.modelEvidence, /ticket analytics/);
  assert.ok(answer.sources.some(item => item.url.endsWith('#ai-support-desk')));
  assert.ok(!answer.sources.some(item => item.url.endsWith('#prerequisites')));
});

test('recognizes decorated project overview headings and provides evidence for code-only projects', () => {
  const url = `${owner}/sample`;
  const doc = { path: 'README.md', heading: '🚀 Project Overview', text: 'Ask questions about a PDF using passages retrieved from the document.', url: url + '/blob/main/README.md#project-overview' };
  const code = { path: 'main.py', kind: 'source', heading: 'main.py', text: 'def retrieve_pdf_passages(question):\n    return database.search(question)', url: url + '/blob/main/main.py#L1-L2' };
  const getAnswer = chunks => createSearch({ projects: [{ repo: 'sample', url, summary: '', stack: [], chunks }] })('What does this project do?', 'sample');
  assert.match(getAnswer([doc, code]).answer, /questions about a PDF/);
  assert.match(getAnswer([code]).modelEvidence, /retrieve_pdf_passages/);
  assert.equal(getAnswer([code]).hasEvidence, true);
  assert.equal(getAnswer([]).hasEvidence, false);
});
