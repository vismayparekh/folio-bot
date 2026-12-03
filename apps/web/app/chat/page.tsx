import { getProjects } from '../../lib/index';
import Chat from './chat';

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { project } = await searchParams;
  const scope = typeof project === 'string' && /^[\w.-]{1,100}$/.test(project) ? project : undefined;
  const projects = scope ? [] : await getProjects().catch(() => null);
  return <Chat scope={scope} projects={projects} />;
}
