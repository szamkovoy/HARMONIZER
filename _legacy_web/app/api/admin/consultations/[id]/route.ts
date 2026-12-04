import { json } from "../../../_utils/supabase";
import { adminConsultation, adminDetail } from "../service";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return adminConsultation(req, async db => json(await adminDetail(db, id)));
}
