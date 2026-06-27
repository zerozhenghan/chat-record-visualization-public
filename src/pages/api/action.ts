import { addTodoItem } from '../../lib/data.js';

export async function POST({ request }) {
  try {
    const { text, cardId } = await request.json();
    const result = addTodoItem(text, cardId);
    return new Response(JSON.stringify(result), {
      status: result.ok ? 200 : 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ ok: false, error: String(error instanceof Error ? error.message : error) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}
