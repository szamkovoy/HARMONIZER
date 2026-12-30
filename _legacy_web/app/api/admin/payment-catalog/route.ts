import { createServiceSupabase, errorResponse, json, requireAdmin } from "../../_utils/supabase";
import { saveCatalogProduct } from "./saveCatalogProduct";
import { loadCatalogRows, withLavaOffers } from "./catalogItem";

export const runtime = "nodejs";

/** Каталог продуктов: платные и бесплатные. */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const db = createServiceSupabase();
    const rows = await loadCatalogRows(db);
    const { items, lavaError } = await withLavaOffers(rows);
    return json({ items, lavaError });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Only free products can be created from the editor. */
export async function POST(req: Request) {
  return saveCatalogProduct(req, null);
}
