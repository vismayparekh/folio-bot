(() => {
  const hostId = 'readme-chat-widget';
  const marker = 'a[title="README Chat Widget"]';
  const readmeSelector = 'article.markdown-body, [data-testid="readme"] .markdown-body';
  if (document.getElementById(hostId)) return;

  const host = document.createElement('div');
  host.id = hostId;
  const shadow = host.attachShadow({ mode: 'closed' });
  const theme = new CSSStyleSheet();
  theme.replaceSync(`
    :host {
      all: initial;
      position: fixed;
      z-index: 10000;
      right: max(16px, env(safe-area-inset-right));
      bottom: max(16px, env(safe-area-inset-bottom));
      width: min(420px, calc(100vw - 32px));
      pointer-events: none;
      font: 16px/1.45 system-ui, sans-serif;
      color: #172238;
    }
    *, *::before { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button, input { font: inherit; }
    button { cursor: pointer; }
    :focus-visible { outline: 2px solid #2563eb; outline-offset: 3px; }
    .panel, .launcher { pointer-events: auto; box-shadow: 0 10px 32px #0f172a32; }
    .panel {
      display: flex;
      flex-direction: column;
      max-height: calc(100dvh - 100px);
      padding: 16px;
      margin-bottom: 12px;
      border: 1px solid #dbe3ef;
      border-radius: 24px;
      background: #fff;
    }
    header, form { display: flex; align-items: center; gap: 8px; }
    header { flex-shrink: 0; padding-bottom: 8px; border-bottom: 1px solid #dbe3ef; }
    h2 { flex: 1; margin: 0; font-size: 20px; }
    .close { background: transparent; color: #172238; }
    .close, .send { min-width: 44px; min-height: 44px; border: 0; border-radius: 10px; }
    .close:hover { background: #edf4ff; }
    .context { display: flex; justify-content: space-between; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px 0 0; font-size: 13px; }
    .scope { color: #334e84; font-weight: 700; overflow-wrap: anywhere; }
    .reset, .browse summary { color: #184aaa; background: #edf4ff; border: 0; border-radius: 8px; padding: 6px 9px; }
    .browse { margin: 8px 0 0; font-size: 13px; }
    .browse summary { cursor: pointer; }
    .browse input { border: 1px solid #cdd7e6; margin-top: 7px; }
    .project-list { list-style: none; padding: 0; margin: 5px 0; max-height: min(185px, 22dvh); overflow: auto; }
    .project-list button { display: block; width: 100%; text-align: left; padding: 6px 9px; border: 0; border-bottom: 1px solid #dbe3ef; background: #fff; color: #172238; overflow-wrap: anywhere; }
    .project-list button:hover { background: #edf4ff; }
    .project-list small { display: block; color: #40516e; }
    .project-status { margin: 4px 0; overflow-wrap: anywhere; }
    .prompts { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 8px; }
    .prompt { border: 1px solid #cdd7e6; border-radius: 9px; padding: 5px 8px; color: #184aaa; background: #fff; font-size: 12px; }
    .sources { margin-top: 6px; font-size: 13px; }
    .sources summary { cursor: pointer; color: #184aaa; }
    .sources a { display: block; }
    .message { white-space: pre-wrap; }
    .message a { color: #184aaa; }
    .send:disabled { opacity: .55; cursor: default; }
    .log {
      display: flex;
      flex-direction: column;
      gap: 8px;
      overflow: auto;
      overscroll-behavior: contain;
      min-height: 0;
      max-height: 40dvh;
      margin: 12px 0;
    }
    .message { align-self: start; max-width: 94%; padding: 10px 12px; border-radius: 14px; background: #edf4ff; overflow-wrap: anywhere; }
    .visitor { align-self: end; background: #dbeafe; }
    form { flex-shrink: 0; padding: 4px; border: 1px solid #cdd7e6; border-radius: 14px; }
    input { flex: 1; width: 100%; min-width: 0; padding: 8px; border: 0; border-radius: 8px; color: #172238; background: #fff; }
    .send { padding: 0 12px; }
    .send, .launcher { color: #fff; background: #2563eb; }
    .send:hover, .launcher:hover { background: #194fc5; }
    .launcher { display: grid; place-items: center; width: 56px; height: 56px; margin-left: auto; border: 0; border-radius: 50%; }
    .bubble { position: relative; width: 24px; height: 21px; border: 2px solid currentColor; border-radius: 50%; }
    .bubble::before { content: ''; position: absolute; bottom: -3px; left: 0; width: 6px; height: 6px; border: solid currentColor; border-width: 0 0 2px 2px; transform: skew(-12deg, -12deg); }
  `);
  shadow.adoptedStyleSheets = [theme];

  function create(tag, attrs = {}, text = '') {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    node.textContent = text;
    return node;
  }

  const panel = create('section', { id: 'panel', class: 'panel', 'aria-labelledby': 'title', hidden: '' });
  const header = create('header');
  const title = create('h2', { id: 'title' }, 'FolioBot');
  const close = create('button', { class: 'close', type: 'button', 'aria-label': 'Minimize chat' }, '−');
  const context = create('div', { class: 'context' });
  const scopeLabel = create('span', { class: 'scope', role: 'status' });
  const reset = create('button', { class: 'reset', type: 'button' }, 'New chat');
  const browse = create('details', { class: 'browse' });
  const browseLabel = create('summary', {}, 'Browse projects');
  const search = create('input', { type: 'search', 'aria-label': 'Search projects', placeholder: 'Search projects…' });
  const directoryStatus = create('p', { class: 'project-status', role: 'status' });
  const directory = create('ul', { class: 'project-list' });
  const prompts = create('div', { class: 'prompts', 'aria-label': 'Suggested questions' });
  const log = create('div', { class: 'log', role: 'log', 'aria-label': 'Conversation', tabindex: '0' });
  const form = create('form');
  const input = create('input', { 'aria-label': 'Ask a question', placeholder: 'Ask a question…', maxlength: '500', autocomplete: 'off' });
  const send = create('button', { class: 'send', type: 'submit' }, 'Send');
  const launcher = create('button', { class: 'launcher', type: 'button', 'aria-label': 'Open README Chat', 'aria-controls': 'panel', 'aria-expanded': 'false' });

  function addMessage(text, visitor = false, sources = []) {
    const message = create('div', { class: visitor ? 'message visitor' : 'message' }, text);
    const citations = create('details', { class: 'sources' });
    const links = [];
    for (const source of sources) {
      try {
        const url = new URL(source.url);
        if (url.origin !== 'https://github.com') continue;
        links.push(create('a', { href: url.href, target: '_blank', rel: 'noopener noreferrer' }, source.label));
      } catch {
        continue;
      }
    }
    if (links.length) {
      citations.append(create('summary', {}, `Sources · ${links.length}`), ...links);
      message.append(citations);
    }
    log.append(message);
    log.scrollTop = log.scrollHeight;
  }

  function setOpen(open) {
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    launcher.setAttribute('aria-label', open ? 'Minimize README Chat' : 'Open README Chat');
    (open ? input : launcher).focus();
    if (open) log.scrollTop = log.scrollHeight;
  }

  header.append(title, close);
  form.append(input, send);
  launcher.append(create('span', { class: 'bubble', 'aria-hidden': 'true' }));
  context.append(scopeLabel, reset);
  browse.append(browseLabel, search, directoryStatus, directory);
  panel.append(header, context, browse, log, prompts, form);
  shadow.append(panel, launcher);

  launcher.addEventListener('click', () => setOpen(panel.hidden));
  close.addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
    }
  });

  let activeReadme = null;
  let previousQuestion;
  let activeProject;
  let pending = false;
  let fixedProject;
  let selectedProject;
  let projects;
  let loadingProjects = false;
  let conversation = 0;

  function startChat(project) {
    conversation++;
    pending = false;
    send.disabled = false;
    selectedProject = project;
    previousQuestion = undefined;
    activeProject = undefined;
    input.value = '';
    scopeLabel.textContent = project ? `Project: ${project}` : 'All projects';
    log.replaceChildren();
    addMessage(project ? `What would you like to know about ${project}?` : 'Browse projects or ask me about this portfolio.');
    prompts.replaceChildren();
    const suggestions = project
      ? [['Overview', 'What does this project do?'], ['Tech stack', 'What technologies does this project use?'], ['Setup', 'How do I run this project locally?']]
      : [['Python projects', 'Which projects use Python?'], ['Project list', 'List all repositories']];
    for (const [label, question] of suggestions) {
      const button = create('button', { class: 'prompt', type: 'button' }, label);
      button.addEventListener('click', () => {
        if (pending) return;
        input.value = question;
        form.requestSubmit();
      });
      prompts.append(button);
    }
  }

  function showProjects() {
    const query = search.value.trim().toLowerCase();
    const matches = projects.filter(project => [project.repo, project.summary, ...project.stack]
      .join(' ').toLowerCase().includes(query));
    directory.replaceChildren();
    directoryStatus.textContent = matches.length ? '' : 'No matching projects.';
    for (const project of matches) {
      const button = create('button', { type: 'button' }, project.repo);
      const description = project.summary || project.stack.join(' · ');
      if (description) button.append(create('small', {}, description));
      button.addEventListener('click', () => {
        startChat(project.repo);
        browse.open = false;
        input.focus();
      });
      const item = create('li');
      item.append(button);
      directory.append(item);
    }
  }

  browse.addEventListener('toggle', async () => {
    const link = readmeLink();
    if (!browse.open || projects || loadingProjects || !link) return;
    const page = activeReadme;
    loadingProjects = true;
    directoryStatus.textContent = 'Loading projects…';
    try {
      const reply = await chrome.runtime.sendMessage({ type: 'folio-projects', origin: new URL(link.href).origin });
      if (activeReadme !== page) return;
      if (reply.error) directoryStatus.textContent = reply.error;
      else {
        projects = reply.projects;
        showProjects();
      }
    } catch {
      if (activeReadme === page) directoryStatus.textContent = 'Project list unavailable. You can still ask a question.';
    } finally {
      if (activeReadme === page) loadingProjects = false;
    }
  });
  search.addEventListener('input', () => { if (projects) showProjects(); });
  reset.addEventListener('click', () => {
    startChat(fixedProject);
    input.focus();
  });

  function readmeLink() {
    for (const readme of document.querySelectorAll(readmeSelector)) {
      for (const link of readme.querySelectorAll(marker)) {
        const url = new URL(link.href);
        if (url.pathname === '/chat' && !url.username && !url.password &&
            (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost'))) {
          return link;
        }
      }
    }
    return null;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = input.value.trim();
    const link = readmeLink();
    if (!question || pending || !link) return;
    const page = activeReadme;
    const turn = conversation;
    const url = new URL(link.href);
    addMessage(question, true);
    input.value = '';
    pending = true;
    send.disabled = true;
    try {
      const reply = await chrome.runtime.sendMessage({
        type: 'folio-chat', origin: url.origin, question, previousQuestion, activeProject,
        scope: fixedProject || selectedProject,
      });
      if (activeReadme !== page || conversation !== turn) return;
      if (reply.error) addMessage(reply.error);
      else {
        previousQuestion = question;
        activeProject = reply.activeProject;
        addMessage(reply.answer, false, reply.sources);
      }
    } catch {
      if (activeReadme === page && conversation === turn) addMessage('Couldn’t reach FolioBot. Try again shortly.');
    } finally {
      if (conversation === turn) {
        pending = false;
        send.disabled = false;
      }
    }
  });

  function syncPage() {
    const link = readmeLink();
    const page = link ? location.pathname + location.search + ' ' + link.href : null;
    if (page !== activeReadme) {
      activeReadme = page;
      panel.hidden = true;
      launcher.setAttribute('aria-expanded', 'false');
      launcher.setAttribute('aria-label', 'Open README Chat');
      fixedProject = link ? new URL(link.href).searchParams.get('project') || undefined : undefined;
      browse.hidden = Boolean(fixedProject);
      browse.open = false;
      search.value = '';
      projects = undefined;
      loadingProjects = false;
      directoryStatus.textContent = '';
      directory.replaceChildren();
      if (page) startChat(fixedProject);
      else log.replaceChildren();
    }

    if (link && !host.isConnected) document.body.append(host);
    if (!link && host.isConnected) host.remove();
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest(marker);
    if (!link || link !== readmeLink()) return;
    syncPage();
    event.preventDefault();
    event.stopPropagation();
    setOpen(true);
  }, { capture: true });

  document.addEventListener('turbo:load', syncPage);
  document.addEventListener('turbo:render', syncPage);
  window.addEventListener('popstate', syncPage);
  syncPage();
})();
