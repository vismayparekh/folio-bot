chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (!['folio-chat', 'folio-projects'].includes(request?.type) || !sender.url?.startsWith('https://github.com/')) return;
  ask(request).then(reply, () => reply({ error: 'Couldn’t reach FolioBot. Try again shortly.' }));
  return true;
});

async function ask({ type, origin, question, previousQuestion, scope, activeProject }) {
  const endpoint = new URL(origin);
  if (endpoint.origin !== origin || !(
    endpoint.protocol === 'https:' || (endpoint.protocol === 'http:' && endpoint.hostname === 'localhost')
  )) return { error: 'Invalid FolioBot address.' };

  const pattern = `${endpoint.protocol}//${endpoint.hostname}/*`;
  if (!await chrome.permissions.contains({ origins: [pattern] })) {
    return { error: `Allow ${endpoint.hostname} in the FolioBot extension options, then send your question again.` };
  }

  if (type === 'folio-projects') {
    const response = await fetch(new URL('/api/projects', endpoint), {
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { error: 'Project list unavailable. You can still ask a question.' };
    const projects = await response.json();
    if (!Array.isArray(projects)) return { error: 'Project list unavailable.' };
    return { projects: projects.slice(0, 1000).filter(project =>
      typeof project?.repo === 'string' && /^[\w.-]{1,100}$/.test(project.repo)).map(project => ({
      repo: project.repo,
      summary: typeof project.summary === 'string' ? project.summary.slice(0, 240) : '',
      stack: Array.isArray(project.stack) ? project.stack.filter(item => typeof item === 'string').slice(0, 8) : [],
    })) };
  }

  const response = await fetch(new URL('/api/chat', endpoint), {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, previousQuestion, scope, activeProject }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return { error: 'The project API is unavailable. Try again shortly.' };
  const body = await response.json();
  if (typeof body.answer !== 'string' || !Array.isArray(body.sources)) {
    return { error: 'This address did not return a FolioBot answer.' };
  }
  return {
    activeProject: typeof body.activeProject === 'string' && /^[\w.-]{1,100}$/.test(body.activeProject) ? body.activeProject : null,
    answer: body.answer.slice(0, 8000),
    sources: body.sources.filter(item => typeof item?.url === 'string' && typeof item?.label === 'string').slice(0, 100),
  };
}
