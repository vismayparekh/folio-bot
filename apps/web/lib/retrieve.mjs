import { reviewedOverviews } from './overviews.mjs';
import MiniSearch from 'minisearch';

const stop = new Set('a an about are can could do does for give how i in is it its me my of on please project projects repo repos repositories show tell that the this to use uses using what which who with work'.split(' '));
const normalize = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const source = (url, label) => ({ url, label });
const isCode = item => ['source', 'test', 'manifest'].includes(item.kind);
const fileSource = (repo, item) => source(item.url, `${repo} · ${item.heading ?? item.path}`);

const typoWords = new Map(Object.entries({
  wht: 'what', waht: 'what', whch: 'which', projct: 'project', projcts: 'projects',
  abot: 'about', abut: 'about', pythn: 'python', pyhton: 'python', savd: 'saved',
  submt: 'submit', localy: 'locally', instal: 'install', sumary: 'summary', stak: 'stack',
}));

function repairQuestion(question) {
  return question.replace(/\b[a-z]+\b/gi, (word, offset) => {
    // Leave explicit URLs and file paths untouched.
    const tokenStart = question.lastIndexOf(' ', offset - 1) + 1;
    const tokenEnd = question.indexOf(' ', offset);
    const token = question.slice(tokenStart, tokenEnd === -1 ? undefined : tokenEnd);
    return /[/.@_-]/.test(token.replace(/[.!?]+$/, '')) ? word : typoWords.get(word.toLowerCase()) ?? word;
  });
}

const handlerPath = /(?:^|\/)(?:views?|controllers?|handlers?|policies|permissions?|services?)(?:[./_-]|$)/i;
const modelPath = /(?:^|\/)(?:models?|schemas?|serializers?)(?:[./_-]|$)/i;
const settingsPath = /(?:^|\/)(?:settings|config)(?:[./_-]|$)/i;

function evidenceFor(question, search, project) {
  const deadline = /\b(deadline|expired|expires|expiry|expiration)\b/i.test(question);
  const submission = /\b(submit|submits|submitted|submission|submissions)\b/i.test(question);
  const permissions = /\b(who can|permissions?|authorized|authenticated|logged in|login required|access)\b/i.test(question);
  const technical = project && (deadline || submission || permissions);
  const query = technical ? [
    question,
    deadline && 'deadline expired expires take_quiz',
    submission && 'submission submit submitted save serializer',
    permissions && 'permission authentication authorization settings',
  ].filter(Boolean).join(' ') : question;
  const options = {
    boost: { heading: 3, stack: 3, repo: 2 },
    fields: project ? ['heading', 'text', 'stack', 'symbols'] : undefined,
    filter: item => Boolean(item.text) && (!project || item.repo === project.repo),
  };
  const ranked = search.search(query, options);
  if (!technical) return ranked;
  const extra = (item) => {
    const path = item.path ?? '';
    let score = 0;
    if (handlerPath.test(path)) {
      if (deadline && /(?:if|elif|return)\b[^\n]*(?:deadline|expir)/i.test(item.text)) score += 200;
      if (submission && /class\s+\w*Submission\w*|def\s+\w*submit\w*|perform_create/i.test(item.text)) score += 170;
      if (permissions && /permission_classes|has_permission|IsAuthenticated|login_required/i.test(item.text)) score += 60;
    }
    if (submission && modelPath.test(path) && /FormSubmission|submitted_at|submission/i.test(item.text)) score += 135;
    if (permissions && settingsPath.test(path) && /DEFAULT_PERMISSION|DEFAULT_AUTHENTICATION|REST_FRAMEWORK/i.test(item.text)) score += 120;
    return score;
  };
  return ranked.sort((a, b) => extra(b) - extra(a) || b.score - a.score);
}

function focusExcerpt(item, question) {
  if (!isCode(item)) return item;
  const deadline = /\b(deadline|expir\w*)\b/i.test(question);
  const submission = /\bsubmit\w*|\bsubmission\w*/i.test(question);
  const lines = item.text.split('\n');
  const line = lines.findIndex(text => (deadline && /(?:if|elif|return)\b.*(?:deadline|expir)/i.test(text))
    || (submission && /class\s+\w*Submission\w*|def\s+\w*submit\w*/i.test(text))
    || /DEFAULT_PERMISSION|DEFAULT_AUTHENTICATION|permission_classes/i.test(text));
  return line > 3 ? { ...item, text: lines.slice(line - 2).join('\n') } : item;
}

function behaviorFallback(question, evidence) {
  const text = evidence.map(item => item.text).join('\n');
  if (/\b(?:quiz(?:zes)?|submit(?:ting)?|submissions?)\b/i.test(question) && /\bdeadline\b/i.test(question) &&
      evidence.some(item => handlerPath.test(item.path ?? '') &&
        /^\s*if\s+\w+\.Deadline\s*>=\s*(?:timezone|datetime)\.now\s*\(/im.test(item.text))) {
    return 'The quiz submission handler only processes a submission when the current time is at or before the deadline. After the deadline, that check prevents the submission from being processed.';
  }
  if (/\b(?:forms?|submissions?)\b/i.test(question) && /\b(?:saved|submit|stored)\b/i.test(question) &&
      /class SubmissionListCreate\(generics\.ListCreateAPIView\):/.test(text) &&
      /class FormSubmission\(models\.Model\):[\s\S]{0,300}models\.JSONField\(/.test(text)) {
    const permission = /\b(?:who can|permissions?|authorized|authenticated|logged in)\b/i.test(question)
      ? ' The indexed code does not establish who is allowed to submit.' : '';
    return 'Form responses have their own submission handler. Each response is stored as JSON and linked to its form.' + permission;
  }
  return null;
}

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

function documentProse(item) {
  if (!item) return '';
  const text = /\.rst$/i.test(item.path ?? '')
    ? item.text.replace(/^\.\.\s+[^\n]*(?:\n[ \t]+\S[^\n]*)*/gm, '')
      .replace(/^\S[^\n]*\n[=~^-]{3,}[ \t]*$/gm, '')
    : item.text;
  return prose(text);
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
  const files = project.coverage?.files ?? [...new Map(project.chunks.filter(isCode).map(chunk => [chunk.path, chunk])).values()];
  const ordered = files.filter(isCode).sort((a, b) =>
    usefulness(b.path) - usefulness(a.path));
  return [
    ...ordered.filter(file => file.kind === 'source').slice(0, 2),
    ordered.find(file => file.kind === 'manifest'),
    ordered.find(file => file.kind === 'test'),
  ].filter(Boolean).flatMap(file => {
    const parts = project.chunks.filter(part => part.path === file.path);
    return parts.find(part => /(?:\b(?:def|class|function)\s+\w+|\b(?:path|re_path)\s*\(|\.(?:get|post|route)\s*\()/m.test(part.text)) ?? parts[0] ?? [];
  });
}

function projectOverview(project) {
  const repoTitle = normalize(project.repo);
  const headings = [repoTitle, 'readme', 'overview', 'project overview', 'introduction', 'about', 'goal'];
  const isRootReadme = chunk => /^readme(?: \(\d+\))?(?:\.[^/]+)?$/i.test(chunk.path ?? '') ||
    (!chunk.path && /\/readme(?:\.[^/#]+)?(?:#|$)/i.test(chunk.url));
  const documents = project.chunks.filter(chunk => !isCode(chunk) && documentProse(chunk).length >= 25);
  const rootReadme = documents.filter(isRootReadme);
  const introduction = rootReadme.find(chunk => {
    const title = normalize(chunk.heading);
    return title === repoTitle || title.startsWith(repoTitle + ' ');
  }) ?? rootReadme.find(chunk => headings.includes(normalize(chunk.heading))) ??
    documents.find(chunk => headings.includes(normalize(chunk.heading))) ??
    rootReadme.find(chunk => /\b(?:this (?:project|repository|repo)|allows users|designed to)\b/i.test(documentProse(chunk)));
  const intro = documentProse(introduction);
  const reviewed = reviewedOverviews[project.url];
  const reviewedSource = reviewed && reviewed.revision === project.coverage?.revision
    ? (introduction?.path?.endsWith(reviewed.path) ? introduction : project.chunks.find(chunk => chunk.path?.endsWith(reviewed.path)))
    : undefined;
  const summary = excerpt((reviewedSource ? reviewed.summary : '') || prose(project.summary) || intro, 380);
  const description = summary && !/[.!?…]$/.test(summary) ? summary + '.' : summary;
  const detail = reviewedSource ? '' : excerpt(intro, 180);
  const addDetail = detail && description && !normalize(description).includes(normalize(detail)) &&
    !normalize(detail).includes(normalize(description));
  const fromRoutes = description ? null : describeQuizRoutes(project);
  const sample = representativeCode(project);
  const chosen = [...(fromRoutes?.chunks ?? []), ...sample.filter(item =>
    !fromRoutes?.chunks.some(chunk => chunk.path === item.path))].slice(0, 3);
  const fallback = sample.length
    ? `I found implementation evidence for ${project.repo}, but couldn’t verify its purpose from the available excerpts. Try asking about a specific feature or file.`
    : `The public repository title is “${project.repo.replace(/[-_]+/g, ' ')}”. Its public contents don’t establish what was implemented.`;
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
      ...(introduction ? [{ ...introduction, text: intro }] : []),
      ...(reviewedSource && reviewedSource !== introduction ? [reviewedSource] : []),
      ...chosen.filter(item => item.url !== reviewedSource?.url),
    ]),
    coverage,
    answer: [description || fromRoutes?.summary || fallback, addDetail ? detail : ''].filter(Boolean).join(' '),
    sources: [
      source(project.url, project.repo),
      ...(introduction && introduction.url !== project.url ? [fileSource(project.repo, introduction)] : []),
      ...(reviewedSource && reviewedSource !== introduction ? [fileSource(project.repo, reviewedSource)] : []),
      ...chosen.filter(item => item.url !== reviewedSource?.url).map(item => fileSource(project.repo, item)),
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
  const documentedStack = project.chunks.find(item => !isCode(item) &&
    /^(?:tech(?:nology)? stack|technologies used|built with|stack|technologies)$/i.test(normalize(item.heading)));
  const evidence = documentedStack ? [documentedStack, ...manifest.slice(0, 2)] : manifest;
  const stack = project.stack.length ? `GitHub lists: ${project.stack.join(', ')}.` : '';
  const paths = manifest.length ? `Dependency and build files: ${[...new Set(manifest.map(item => item.path))].join(', ')}.` : '';
  return {
    answer: (documentedStack ? excerpt(prose(documentedStack.text), 500) : [stack, paths].filter(Boolean).join(' ')) || 'The indexed evidence does not identify a technology stack.',
    sources: [source(project.url, project.repo), ...evidence.map(item => fileSource(project.repo, item))],
    modelEvidence: modelContext([
      ...(stack ? [{ heading: 'GitHub language and topics', text: stack }] : []),
      ...evidence,
    ]),
    activeProject: project.repo,
    hasEvidence: Boolean(stack || manifest.length),
    commonQuestion: 'What is the technology stack?',
  };
}

function setupAnswer(project) {
  const section = project.chunks.find(chunk => !isCode(chunk) && setupHeading.test(normalize(chunk.heading)));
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
  }).map((doc, id) => ({
    ...doc,
    text: isCode(doc) ? doc.text : documentProse(doc),
    symbols: isCode(doc) ? [...new Set(
      (doc.text.match(/\b[A-Za-z][A-Za-z_]+\b/g) ?? [])
        .filter(word => /_|[a-z][A-Z]/.test(word))
        .flatMap(word => word.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[ _]+/)),
    )].join(' ') : '',
    id,
  }));
  const search = new MiniSearch({
    fields: ['repo', 'heading', 'text', 'stack', 'symbols'],
    storeFields: ['repo', 'heading', 'text', 'url', 'kind', 'path'],
    processTerm: term => stop.has(term.toLowerCase()) ? null : term.toLowerCase(),
  });
  search.addAll(docs);

  return function answer(question, scope, previousQuestion = '', activeProject = '') {
    const rawQuery = question.trim();
    const query = repairQuestion(rawQuery);
    const fixed = findProject(scope);
    if (scope && !fixed) {
      return { answer: 'This repository is outside the configured project index.', sources: [], activeProject: null, hasEvidence: false, modelEvidence: undefined, commonQuestion: undefined };
    }
    // A standalone GitHub link is a request about the project, not a keyword search.
    const standalone = rawQuery.match(/^<?https:\/\/github\.com(\/[\w.-]+\/[\w.-]+)\/?(?:[?#][^\s<>]*)?>?$/i);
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
      const commonOverview = /^(?:this project|what is (?:it|this project)|what does (?:it|this project) do|what (?:is )?(?:it|this project) about|tell me about (?:it|this project)|(?:give me )?(?:a )?summary(?: of (?:it|this project))?|summari[sz]e (?:it|this project))$/.test(target);
      const commonSetup = /^(?:how (?:do i|i|to|can i) (?:run|install|start|set up) (?:(?:it|this project) )?locally|how (?:do i|i|to|can i) (?:run|install|start|set up)(?: it| this project)?|(?:what are the )?(?:local )?setup(?: instructions)?)$/.test(target);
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
    const selected = evidenceFor(query, search, project).filter(item => {
      const key = item.path ? `${item.repo}:${item.path}` : item.url;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 3).map(item => focusExcerpt(item, query));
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
    const verified = behaviorFallback(query, selected);
    const resultProject = selected.every(item => item.repo === selected[0].repo) ? findProject(selected[0].repo) : null;
    return {
      answer: verified ?? selected.map(item => isCode(item)
        ? `${item.path}\n${item.text.split('\n').slice(0, 12).join('\n').slice(0, 500)}`
        : excerpt(item.text, 360)).join('\n\n'),
      modelEvidence: modelContext(selected),
      commonQuestion: undefined,
      sources: selected.map(item => source(item.url, `${item.repo} · ${item.heading}`)),
      activeProject: project?.repo ?? (resultProject && !resultProject.profile ? resultProject.repo : null),
      hasEvidence: !verified,
    };
  };
}
