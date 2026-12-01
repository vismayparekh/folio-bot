'use client';

import { useState, type FormEvent } from 'react';

type Reply = { answer: string; activeProject: string | null; sources: { url: string; label: string }[] };
type Turn = { question: string; reply?: Reply; error?: string };

function isGitHub(url: string) {
  try { return new URL(url).origin === 'https://github.com'; } catch { return false; }
}

export default function Chat({ scope }: { scope?: string }) {
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = input.trim();
    if (!question || pending) return;
    setInput('');
    setPending(true);
    setTurns([...turns, { question }]);
    try {
      const previous = [...turns].reverse().find(turn => turn.reply);
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, scope, previousQuestion: previous?.question, activeProject: previous?.reply?.activeProject }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setTurns([...turns, { question, reply: body }]);
    } catch {
      setTurns([...turns, { question, error: 'Couldn’t load an answer. Try again shortly.' }]);
    } finally {
      setPending(false);
    }
  }

  return <main>
    <h1>{scope ? `Ask about ${scope}` : 'Ask about my projects'}</h1>
    <p>FolioBot finds answers in public GitHub documentation and links to its sources.</p>
    <div role="log" aria-label="Conversation">
      {turns.map(({ question, reply, error }, index) => <section key={index}>
        <p className="question">{question}</p>
        {reply && <div className="answer">
          <p>{reply.answer}</p>
          <ul>{reply.sources.filter(source => isGitHub(source.url)).map(source =>
            <li key={source.url}><a href={source.url}>{source.label}</a></li>)}</ul>
        </div>}
        {error && <p>{error}</p>}
      </section>)}
    </div>
    <form onSubmit={ask}>
      <input aria-label="Question" placeholder="Ask a question…" value={input} maxLength={500}
        onChange={event => setInput(event.target.value)} />
      <button disabled={pending || !input.trim()} type="submit">Send</button>
    </form>
    {pending && <p role="status">Finding sources…</p>}
  </main>;
}
