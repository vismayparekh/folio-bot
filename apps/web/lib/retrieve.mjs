import MiniSearch from 'minisearch';

const stop = new Set('a an about are can could do does for give how i in is it its me my of on please project projects repo repos repositories show tell that the this to use uses using what which who with work'.split(' '));
const normalize = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const source = (url, label) => ({ url, label });
const isCode = item => ['source', 'test', 'manifest'].includes(item.kind);
const fileSource = (repo, item) => source(item.url, `${repo} · ${item.heading ?? item.path}`);

function modelContext(items) {
  return items.map(item => `[${item.kind ?? 'documentation'}] ${item.path ?? item.heading}\n${item.text.slice(0, 720)}`)
    .join('\n\n').slice(0, 2400);
}
const setupHeading = /^(?:how to run|run locally|local (?:setup|development)|getting started|quick ?start|setup|installation|install(?:ation)? instructions|development setup)\b/i;

function prose(text) {
  return text.replace(/^```[^\n]*\n[\s\S]*?(?:^```[^\n]*$|$(?![\s\S]))/gm, '')
    .split('\n').filter(line => !/^\s*(?:\||---+$|https?:\/\/\S+\s*$)/.test(line)).join('\n')
    .replace(/\[([^\]]+)\]\([^\n)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '').replace(/^[ \t]*[-*] /gm, '• ')
    .replace(/([^\n])\n(?=[^\n•])/g, '$1 ').trim();
}

function excerpt(text, limit) {
  if (text.length <= limit) return text;
  const head = text.slice(0, limit);
  const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (end > limit / 2) return head.slice(0, end + 1);
  return head.replace(/\s+\S*$/, '') + '…';
}

const routeActions = new Map([
  ['create_quiz', 'create quizzes'], ['edit_quiz', 'edit quizzes'],
  ['take_quiz', 'take quizzes'], ['show_results', 'view results'],
]);

function describeQuizRoutes(project) {
  const routes = project.chunks
    .filter(chunk => chunk.kind === 'source' && /(?:^|\/)urls\.py$/.test(chunk.path))
    .map(chunk => ({
      chunk,
      names: [...chunk.text.matchAll(/^\s*(?:path|re_path)\(.*?\bname\s*=\s*['"]([\w-]+)['"]/gm)]
        .map(match => match[1].toLowerCase()),
    }));
  const evidence = routes.filter(route => route.names.some(name => routeActions.has(name) || /^(?:teacher|student)_dashboard$/.test(name)));
  const names = new Set(evidence.flatMap(route => route.names));
  const actions = [...routeActions].filter(([name]) => names.has(name)).map(([, action]) => action);
  if (!names.has('take_quiz') || actions.length < 2) return null;
  const dashboards = names.has('teacher_dashboard') && names.has('student_dashboard')
    ? ' with separate pages for teachers and students'
    : '';
  const actionsText = new Intl.ListFormat('en').format(actions);
  return {
    summary: `${project.repo} is a web app for running quizzes${dashboards}. Its code shows that users can ${actionsText}.`,
    chunks: evidence.map(({ chunk }) => chunk),
  };
}

function representativeCode(project) {
  const usefulness = path => /(?:^|\/)(?:routes?|urls?|views?|controllers?)(?:[._/-]|$)/i.test(path) ? 4
    : /(?:^|\/)(?:models?|schemas?|services?)(?:[._/-]|$)/i.test(path) ? 3
      : /(?:^|\/)(?:app|server|main|index)[.]/i.test(path) ? 2 : 1;
  const ordered = (project.coverage?.files ?? []).filter(isCode).sort((a, b) =>
    usefulness(b.path) - usefulness(a.path));
  return [
    ...ordered.filter(file => file.kind === 'source').slice(0, 2),
    ordered.find(file => file.kind === 'manifest'),
    ordered.find(file => file.kind === 'test'),
  ].filter(Boolean).flatMap(file => project.chunks.find(part => part.path === file.path) ?? []);
}

function projectOverview(project) {
  const introduction = project.chunks.find(chunk =>
    [normalize(project.repo), 'readme', 'overview', 'introduction', 'about'].includes(normalize(chunk.heading)) &&
    prose(chunk.text).length >= 25);
  const summary = excerpt(prose(project.summary) || prose(introduction?.text ?? ''), 300);
  const description = summary && !/[.!?…]$/.test(summary) ? summary + '.' : summary;
  const detail = excerpt(prose(introduction?.text ?? ''), 180);
  const addDetail = detail && description && !normalize(description).includes(normalize(detail)) &&
    !normalize(detail).includes(normalize(description));
  const fromRoutes = description ? null : describeQuizRoutes(project);
  const sample = representativeCode(project);
  const chosen = [...(fromRoutes?.chunks ?? []), ...sample.filter(item =>
    !fromRoutes?.chunks.some(chunk => chunk.path === item.path))].slice(0, introduction ? 1 : 3);
  const directories = project.coverage?.top_directories ?? [];
  const coverage = project.coverage ? {
    indexedFiles: project.coverage.files.length,
    eligibleFiles: project.coverage.eligible_files,
    treeComplete: project.coverage.tree_complete,
  } : undefined;
  return {
    modelEvidence: modelContext([
      ...(description || fromRoutes ? [{ heading: 'Project overview', text: description || fromRoutes.summary }] : []),
      ...(directories.length ? [{ heading: 'Repository structure', text: directories.join(', ') }] : []),
      ...(introduction ? [introduction] : []),
      ...chosen,
    ]),
    coverage,
    answer: [description || fromRoutes?.summary || `I found public files for ${project.repo}, but the available project description does not explain what it does.`, addDetail ? detail : ''].filter(Boolean).join(' '),
    sources: [
      source(project.url, project.repo),
      ...(introduction && introduction.url !== project.url ? [fileSource(project.repo, introduction)] : []),
      ...chosen.map(item => fileSource(project.repo, item)),
    ],
    activeProject: project.repo,
    hasEvidence: Boolean(description || chosen.length),
  };
}

function technologyAnswer(project) {
  const pathsSeen = new Set();
  const manifest = project.chunks.filter(item => {
    if (item.kind !== 'manifest' || pathsSeen.has(item.path)) return false;
    pathsSeen.add(item.path);
    return true;
  }).slice(0, 3);
  const stack = project.stack.length ? `GitHub lists: ${project.stack.join(', ')}.` : '';
  const paths = manifest.length ? `Dependency and build files: ${[...new Set(manifest.map(item => item.path))].join(', ')}.` : '';
  return {
    answer: [stack, paths].filter(Boolean).join(' ') || 'The indexed evidence does not identify a technology stack.',
    sources: [source(project.url, project.repo), ...manifest.map(item => fileSource(project.repo, item))],
    modelEvidence: modelContext([
      ...(stack ? [{ heading: 'GitHub language and topics', text: stack }] : []),
      ...manifest,
    ]),
    activeProject: project.repo,
    hasEvidence: Boolean(stack || manifest.length),
    commonQuestion: 'What is the technology stack?',
  };
}

function setupAnswer(project) {
  const section = project.chunks.find(chunk => !isCode(chunk) && setupHeading.test(chunk.heading));
  if (!section) return null;
  const commands = [...section.text.matchAll(/^```[^\n]*\n([\s\S]*?)^```[ \t]*$/gm)]
    .map(match => match[1].trim()).filter(block => block && block.length <= 400).slice(0, 3);
  const intro = excerpt(prose(section.text), 240);
  const answer = commands.length
    ? [intro.split(/\n\n/)[0] || `The ${project.repo} README lists these setup commands:`, ...commands].join('\n\n')
    : intro;
  if (!answer) return null;
  return {
    answer,
    modelEvidence: modelContext([section]),
    sources: [source(section.url, `${project.repo} · ${section.heading}`)],
    activeProject: project.repo,
    hasEvidence: true,
  };
}

export function createSearch(index) {
  const projects = index.projects;
  const portfolio = projects.filter(project => !project.profile);
  const byURL = new Map(projects.map(project => [new URL(project.url).pathname.toLowerCase(), project]));
  const findProject = slug => slug && projects.find(project => project.repo.toLowerCase() === slug.toLowerCase());
  const namedProjects = query => {
    const text = ` ${normalize(query)} `;
    const matches = portfolio.filter(project => text.includes(` ${normalize(project.repo)} `));
    return matches.filter(project => !matches.some(other => other !== project &&
      ` ${normalize(other.repo)} `.includes(` ${normalize(project.repo)} `)));
  };
  const docs = projects.flatMap(project => {
    const card = { repo: project.repo, heading: project.repo, text: project.summary, stack: project.stack.join(' '), url: project.url };
    return [card, ...project.chunks.map(chunk => ({ ...chunk, repo: project.repo, stack: '' }))];
  }).map((doc, id) => ({ ...doc, text: isCode(doc) ? doc.text : prose(doc.text), id }));
  const search = new MiniSearch({
    fields: ['repo', 'heading', 'text', 'stack'],
    storeFields: ['repo', 'heading', 'text', 'url', 'kind', 'path'],
    processTerm: term => stop.has(term.toLowerCase()) ? null : term.toLowerCase(),
  });
  search.addAll(docs);

  return function answer(question, scope, previousQuestion = '', activeProject = '') {
    const query = question.trim();
    const fixed = findProject(scope);
    if (scope && !fixed) {
      return { answer: 'This repository is outside the configured project index.', sources: [], activeProject: null, hasEvidence: false, modelEvidence: undefined, commonQuestion: undefined };
    }
    // A standalone GitHub link is a request about the project, not a keyword search.
    const standalone = query.match(/^<?https:\/\/github\.com(\/[\w.-]+\/[\w.-]+)\/?(?:[?#][^\s<>]*)?>?$/i);
    if (standalone) {
      const linked = byURL.get(standalone[1].replace(/\.git$/i, '').toLowerCase()) ??
        byURL.get(standalone[1].toLowerCase());
      if (!linked || (fixed && linked !== fixed)) {
        return {
          answer: fixed ? `This chat is scoped to ${fixed.repo}. Open the portfolio chat to ask about another project.`
            : 'That repository is outside the configured project index.',
          sources: fixed ? [source(fixed.url, fixed.repo)] : [],
          activeProject: fixed?.repo ?? null,
          hasEvidence: false,
          modelEvidence: undefined,
          commonQuestion: undefined,
        };
      }
      return { ...projectOverview(linked), commonQuestion: 'What does this project do?' };
    }
    const setup = /\b(install|setup|set up|getting started|run|start|launch)\b/i.test(query);
    const summary = /\b(summary|summari[sz]e|overview|tell me about)\b/i.test(query);
    const names = namedProjects(query);
    const technology = query.match(/\b(?:use|using|with|built in)\s+([\w+#.-]+)\s*[?!.]*$/i)?.[1]?.toLowerCase();
    const plural = /\b(projects|repos|repositories)\b/i.test(query);
    const list = /^(?:list|show|what|which)\b.*\b(?:projects|repos|repositories)\b\s*(?:(?:can i explore|are available)\s*)?\??$/i.test(query);
    if (!fixed && !names.length && plural && /\b(?:tech(?:nology)? stack|technologies)\b/i.test(query)) {
      const known = portfolio.filter(project => project.stack.length);
      return {
        answer: known.length
          ? ['GitHub languages and topics by project:', ...known.map(project =>
            `• ${project.repo}: ${project.stack.join(', ')}`)].join('\n')
          : 'No project languages or topics are available in the index.',
        sources: known.map(project => source(project.url, project.repo)),
        activeProject: null,
        hasEvidence: false,
        modelEvidence: undefined,
        commonQuestion: undefined,
      };
    }
    if (!fixed && !names.length && (list || (technology && plural))) {
      const matches = technology ? portfolio.filter(project => project.stack.some(item => item.toLowerCase() === technology)) : portfolio;
      return {
        answer: matches.length
          ? (technology ? matches.map(project => `• ${project.repo}${project.summary ? ' — ' + project.summary : ''}`).join('\n') : 'Here are the public projects in the index.')
          : 'No public projects match that request.',
        sources: matches.map(project => source(project.url, project.repo)),
        activeProject: null,
        hasEvidence: false,
        modelEvidence: undefined,
        commonQuestion: undefined,
      };
    }
    const last = namedProjects(previousQuestion ?? '');
    const explicit = names.length === 1 ? names[0] : null;
    const contextual = names.length === 0 && !plural && !/\b(?:vismay|portfolio|profile)\b/i.test(query);
    const project = fixed || explicit || (contextual ? findProject(activeProject) || (last.length === 1 ? last[0] : null) : null);

    if (fixed && names.length && !names.some(candidate => candidate.repo === fixed.repo)) {
      return { answer: `This chat is scoped to ${fixed.repo}. Open the portfolio chat to ask about another project.`, sources: [source(fixed.url, fixed.repo)], activeProject: fixed.repo, hasEvidence: false, modelEvidence: undefined, commonQuestion: undefined };
    }
    if (project) {
      const title = normalize(project.repo);
      const phrasing = normalize(query);
      const target = phrasing === title ? 'this project' : phrasing.replace(` ${title}`, ' this project');
      const commonOverview = /^(?:this project|what is (?:it|this project)|what does (?:it|this project) do|what is (?:it|this project) about|tell me about (?:it|this project)|(?:give me )?(?:a )?summary(?: of (?:it|this project))?|summari[sz]e (?:it|this project))$/.test(target);
      const commonSetup = /^(?:how (?:do i|to|can i) (?:run|install|start|set up) (?:(?:it|this project) )?locally|how (?:do i|to|can i) (?:run|install|start|set up)(?: it| this project)?|(?:what are the )?(?:local )?setup(?: instructions)?)$/.test(target);
      const commonStack = /^(?:tech(?:nology)? stack|what (?:is (?:the )?tech(?:nology)? stack(?: of (?:it|this project))?|tech(?:nology)? stack does (?:it|this project) use|(?:technologies|frameworks) does (?:it|this project) use))$/.test(target);
      if (commonStack) return technologyAnswer(project);
      if (setup) {
        const response = setupAnswer(project);
        if (response) {
          const installOnly = /\binstall\b/.test(target);
          return {
            ...response,
            commonQuestion: commonSetup
              ? (installOnly ? 'How do I install this project?' : 'How do I run this project locally?')
              : undefined,
          };
        }
      }
      if (!setup && commonOverview) return { ...projectOverview(project), commonQuestion: 'What does this project do?' };
    }
    if (project && !setup) {
      const title = normalize(project.repo);
      const overviewPhrases = [title, `what is ${title}`, `what does ${title} do`, `explain ${title}`, 'what is it', 'what does it do'];
      if (summary || overviewPhrases.includes(normalize(query))) return { ...projectOverview(project), commonQuestion: undefined };
    }
    if (!project && summary && /^(?:(?:give me|show me) (?:a )?)?(?:summary|overview|summari[sz]e)(?: please)?$/i.test(normalize(query))) {
      return { answer: 'Which project would you like me to summarize?', sources: [], activeProject: null, hasEvidence: false, modelEvidence: undefined, commonQuestion: undefined };
    }

    const seen = new Set();
    const selected = search.search(query, {
      boost: { heading: 3, stack: 3, repo: 2 },
      fields: project ? ['heading', 'text', 'stack'] : undefined,
      filter: result => Boolean(result.text) && (!project || result.repo === project.repo),
    }).filter(item => {
      const key = item.path ? `${item.repo}:${item.path}` : item.url;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 3);
    if (!selected.length) {
      return {
        answer: 'I couldn’t find a supported answer in the indexed public documentation.',
        sources: project ? [source(project.url, project.repo)] : [],
        activeProject: project?.repo ?? null,
        hasEvidence: false,
        modelEvidence: undefined,
        commonQuestion: undefined,
      };
    }
    const resultProject = selected.every(item => item.repo === selected[0].repo) ? findProject(selected[0].repo) : null;
    return {
      answer: selected.map(item => isCode(item)
        ? `${item.path}\n${item.text.split('\n').slice(0, 12).join('\n').slice(0, 500)}`
        : excerpt(item.text, 360)).join('\n\n'),
      modelEvidence: modelContext(selected),
      commonQuestion: undefined,
      sources: selected.map(item => source(item.url, `${item.repo} · ${item.heading}`)),
      activeProject: project?.repo ?? (resultProject && !resultProject.profile ? resultProject.repo : null),
      hasEvidence: true,
    };
  };
}
