import { buildData } from '../../lib/data.js';

export async function GET() {
  try {
    const data = buildData();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: String(error instanceof Error ? error.stack || error.message : error) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}
