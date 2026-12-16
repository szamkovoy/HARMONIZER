// Быстрая проверка живости API для клиента (выбор сетевого пути в services/netPath.ts).
// Без обращений к БД: важен только факт, что функция поднялась и ответила.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ ok: true, at: new Date().toISOString() });
}
