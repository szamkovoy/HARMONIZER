import { errorResponse, json, requireAdmin } from "../../_utils/supabase";
import { listLavaProducts } from "../../account/lava";
import { summarizeLavaOffer } from "../payment-catalog/catalogItem";

export const runtime = "nodejs";

/** Все офферы автора из общего кэша каталога. Страница не ждёт ответ Lava. */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const products = await listLavaProducts();
    const offers = products.flatMap((product) =>
      product.offers.map((offer) => summarizeLavaOffer(product, offer)),
    );
    return json({ offers });
  } catch (error) {
    return errorResponse(error);
  }
}
