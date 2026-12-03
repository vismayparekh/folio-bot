'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

import type { Project } from '../../lib/index';

type Reply = { answer: string; activeProject: string | null; sources: { url: string; label: string }[] };
type Turn = { question: string; reply?: Reply; error?: string };

function isGitHub(url: string) {
  try { return new URL(url).origin === 'https://github.com'; } catch { return false; }
}

export default function Chat({ scope, projects }: { scope?: string; projects: Project[] | null }) {
  const [filter, setFilter] = useState('');
  const matches = projects?.filter(project => [project.repo, project.summary, ...project.stack]
    .join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView({ block: 'nearest' });
  }, [turns]);

  const prompts = scope ? [
    ['Overview', 'What does this project do?'],
    ['Tech stack', 'What technologies does this project use?'],
    ['Getting started', 'How do I run this project locally?'],
  ] : [
    ['Explore projects', 'Which projects use Python?'],
    ['Project overview', 'What does MaintainerLens do?'],
    ['Getting started', 'How do I run Quiz-Application locally?'],
  ];

  async function ask(question: string, retry = false) {
    question = question.trim();
    if (!question || pending) return;
    if (!retry) setInput('');
    setPending(true);
    const history = retry ? turns.slice(0, -1) : turns;
    setTurns([...history, { question }]);
    try {
      const previous = [...history].reverse().find(turn => turn.reply);
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, scope, previousQuestion: previous?.question, activeProject: previous?.reply?.activeProject }),
      });
      if (!response.ok) throw new Error('Chat request failed');
      const reply: Reply = await response.json();
      setTurns([...history, { question, reply }]);
    } catch {
      setTurns([...history, { question, error: 'Couldn’t load an answer. Try again shortly.' }]);
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(input);
  }

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">✦</span> FolioBot</div>
      <button className="secondary" type="button" disabled={pending || !turns.length} onClick={() => {
        setTurns([]);
        setInput('');
        composer.current?.focus();
      }}>＋ New chat</button>
    </header>
    <main className="workspace">
      <aside className="context" aria-label="Chat context">
        <h2>Chat context</h2>
        <div className="context-card">
          <span className="context-icon" aria-hidden="true">⌘</span>
          <div><strong>{scope || 'Portfolio'}</strong><span>Public GitHub projects</span></div>
        </div>
        {scope ? <p><a href="/chat">Browse all projects</a></p> : <section className="directory" aria-labelledby="project-directory">
          <h2 id="project-directory">Browse projects {projects && <span>· {projects.length}</span>}</h2>
          {projects && projects.length > 0 && <input type="search" aria-label="Search projects" placeholder="Search names or technologies…" value={filter}
            onChange={event => setFilter(event.target.value)} />}
          {matches?.length ? <ul className="project-list">
            {matches.map(project => <li key={project.repo}>
              <a href={`/chat?project=${encodeURIComponent(project.repo)}`}>{project.repo}</a>
              {project.summary && <p>{project.summary}</p>}
              {project.stack.length > 0 && <p>{project.stack.join(' · ')}</p>}
              {isGitHub(project.url) && <a className="repo-link" href={project.url}
                target="_blank" rel="noopener noreferrer" aria-label={`Open ${project.repo} on GitHub in a new tab`}>GitHub ↗</a>}
            </li>)}
          </ul> : <p role="status">{projects === null ? 'Project directory temporarily unavailable.' : projects.length ? 'No projects match your search.' : 'No public projects are indexed yet.'}</p>}
        </section>}
      </aside>
      <div className="chat-panel">
        <div className="chat-content">
          <h1 className={turns.length ? 'conversation-title' : undefined}>{scope ? `Ask about ${scope}` : 'Ask about my projects'}</h1>
          {!turns.length && <>
            <p className="intro">Explore what the projects do, how to run them, and where features live in the code.</p>
            <div className="prompts" aria-label="Suggested questions">
              {prompts.map(([label, question]) => <button key={label} type="button" onClick={() => void ask(question)}>
                <span><strong>{label}</strong><span>{question}</span></span>
                <span aria-hidden="true">↗</span>
              </button>)}
            </div>
          </>}
          <div role="log" aria-label="Conversation" className="conversation">
            {turns.map(({ question, reply, error }, index) => {
              const sources = reply?.sources.filter(source => isGitHub(source.url)) ?? [];
              return <section key={index} className="turn">
                <p className="question"><span className="sr-only">You: </span>{question}</p>
                {(reply || error) && <div className="answer">
                  <div className="answer-label"><span aria-hidden="true">✦</span> FolioBot</div>
                  {reply && <p>{reply.answer}</p>}
                  {sources.length > 0 && <details className="sources">
                    <summary>Sources · {sources.length}</summary>
                    <ul>{sources.map(source => <li key={source.url}>
                      <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label} <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span></a>
                    </li>)}</ul>
                  </details>}
                  {error && <><p>{error}</p>{index === turns.length - 1 && <button type="button" className="secondary retry" onClick={() => void ask(question, true)}>Retry</button>}</>}
                </div>}
              </section>;
            })}
          </div>
          {pending && <p className="pending" role="status"><span aria-hidden="true" /> Finding sources…</p>}
          <div ref={end} />
        </div>
        <div className="composer">
          <form onSubmit={submit}>
            <input ref={composer} aria-label="Question" placeholder="Ask a question…" value={input} maxLength={500}
              onChange={event => setInput(event.target.value)} />
            <button className="send" disabled={pending || !input.trim()} type="submit">Send <span aria-hidden="true">↑</span></button>
          </form>
          <p>Questions are sent to FolioBot to generate an answer.</p>
        </div>
      </div>
    </main>
  </div>;
}
