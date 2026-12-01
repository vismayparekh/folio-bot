import Chat from './chat';

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { project } = await searchParams;
  return <Chat scope={typeof project === 'string' && /^[\w.-]{1,100}$/.test(project) ? project : undefined} />;
}
