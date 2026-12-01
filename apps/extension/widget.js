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
      width: min(370px, calc(100vw - 32px));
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
  const title = create('h2', { id: 'title' }, 'README Chat');
  const close = create('button', { class: 'close', type: 'button', 'aria-label': 'Minimize chat' }, '−');
  const log = create('div', { class: 'log', role: 'log', 'aria-label': 'Conversation', tabindex: '0' });
  const form = create('form');
  const input = create('input', { 'aria-label': 'Ask a question', placeholder: 'Ask a question…', maxlength: '500', autocomplete: 'off' });
  const send = create('button', { class: 'send', type: 'submit' }, 'Send');
  const launcher = create('button', { class: 'launcher', type: 'button', 'aria-label': 'Open README Chat', 'aria-controls': 'panel', 'aria-expanded': 'false' });

  function addMessage(text, visitor = false, sources = []) {
    const message = create('div', { class: visitor ? 'message visitor' : 'message' }, text);
    for (const source of sources) {
      try {
        const url = new URL(source.url);
        if (url.origin !== 'https://github.com') continue;
        message.append(create('br'), create('a', { href: url.href }, source.label));
      } catch {
        continue;
      }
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
  panel.append(header, log, form);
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
    const url = new URL(link.href);
    addMessage(question, true);
    input.value = '';
    pending = true;
    send.disabled = true;
    try {
      const reply = await chrome.runtime.sendMessage({
        type: 'folio-chat', origin: url.origin, question, previousQuestion, activeProject,
        scope: url.searchParams.get('project') || undefined,
      });
      if (activeReadme !== page) return;
      if (reply.error) addMessage(reply.error);
      else {
        previousQuestion = question;
        activeProject = reply.activeProject;
        addMessage(reply.answer, false, reply.sources);
      }
    } catch {
      if (activeReadme === page) addMessage('Couldn’t reach FolioBot. Try again shortly.');
    } finally {
      pending = false;
      send.disabled = false;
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
      input.value = '';
      previousQuestion = undefined;
      activeProject = undefined;
      log.replaceChildren();
      if (page) addMessage('Hi! Ask me about the projects documented here.');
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
