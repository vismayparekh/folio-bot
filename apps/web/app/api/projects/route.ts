import { getProjects } from '../../../lib/index';

export async function GET() {
  try {
    const projects = await getProjects();
    return Response.json(projects.map(({ repo, summary, stack }) => ({ repo, summary, stack })));
  } catch {
    return Response.json({ error: 'The project index is unavailable.' }, { status: 503 });
  }
}
