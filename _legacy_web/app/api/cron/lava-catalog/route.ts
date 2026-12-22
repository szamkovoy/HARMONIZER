import { refreshLavaCatalog } from "../../account/lava";
import { cronSecretDenied } from "../../_utils/emailCronIdle";
import { createServiceSupabase, errorResponse, json } from "../../_utils/supabase";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Every 10 minutes: refresh the shared Lava catalog. Page loads only read the stored row. */
export async function POST(req: Request) {
  const unauthorized = cronSecretDenied(req);
  if (unauthorized) return unauthorized;
  try {
    const result = await refreshLavaCatalog(createServiceSupabase());
    console.log("[lava-catalog]", result);
    return json(result, { status: result.ok || result.keptPrevious ? 200 : 502 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function GET(req: Request) {
  return POST(req);
}
