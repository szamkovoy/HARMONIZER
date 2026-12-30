import { saveCatalogProduct } from "../saveCatalogProduct";

export const runtime = "nodejs";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return saveCatalogProduct(req, (await ctx.params).id);
}
