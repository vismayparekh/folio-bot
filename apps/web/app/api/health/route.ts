import { getSearch } from '../../../lib/index';

export async function GET() {
  try {
    await getSearch();
    return Response.json({ status: 'ok' });
  } catch {
    return Response.json({ status: 'index_unavailable' }, { status: 503 });
  }
}
