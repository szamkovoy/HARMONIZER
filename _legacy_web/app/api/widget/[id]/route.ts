import { resolveIpCountry } from "../../_utils/ipCountry";
import { createServiceSupabase, errorResponse } from "../../_utils/supabase";
import {
  freeElements, freeWidgetTexts,
  defaultWidgetMethod,
  resolveWidgetLocale,
  resolveWidgetTexts,
} from "../../../../lib/paymentWidget/config";
import { asWidgetLocale } from "../../../../lib/paymentWidget/copy";
import {
  availableMethods,
  loadWidget,
  resolveWidgetOffer,
  widgetCorsHeaders,
  widgetJson,
  widgetPreflight,
} from "../widgetServer";

export const runtime = "nodejs";

export function OPTIONS() {
  return widgetPreflight();
}

/**
 * Public widget config for the landing script.
 * Query: lang (requested locale, already resolved from data-lang / browser), tz (IANA).
 * Response: texts in the shown locale, layout, style, prices per method, default method.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const started = Date.now();
  try {
    const { id } = await ctx.params;
    const url = new URL(req.url);
    const db = createServiceSupabase({ fetchTimeoutMs: 5_000 });
    // Keep geo and database latency parallel for the existing paid landing pages.
    // The free response never waits for geo, even if its lookup fails.
    const geoTask = resolveIpCountry(req.headers)
      .catch(() => ({ country: "", source: "none" }))
      .then(geo => ({ geo, ms: Date.now() - started }));
    const widget = await loadWidget(db, id);
    const widgetMs = Date.now() - started;
    if (!widget) return widgetJson({ error: "widget_not_found" }, { status: 404 });

    const requested = asWidgetLocale(url.searchParams.get("lang"));
    const locale = resolveWidgetLocale(widget.config, requested);
    const free = widget.catalog?.product_kind === "free";
    const resolved = (free ? freeWidgetTexts : resolveWidgetTexts)(widget.config, locale);
    const texts = Object.fromEntries(Object.entries(resolved)
      .filter(([key]) => key !== "reminderSubject" && key !== "reminderBody"));

    if (free) {
      return widgetJson({
        id: widget.id, locale, kind: "free", catalogId: widget.catalog!.id,
        available: widget.active && widget.catalog!.active && !widget.config.consultation,
        texts, requireName: widget.config.requireName, elements: freeElements(widget.config),
        style: widget.config.style, methods: [], defaultMethod: null,
      });
    }
    const { geo, ms: geoMs } = await geoTask;
    const country = geo.country || null;
    const offerStarted = Date.now();
    // International prices come from the shared catalog cache, not a live Lava call.
    // If the cache is empty or stale, the independently available RUB form still works.
    const offer = await resolveWidgetOffer(widget, country);
    const methods = availableMethods(offer);
    const preferred = defaultWidgetMethod({ country, timeZone: url.searchParams.get("tz") });
    const defaultMethod = methods.includes(preferred) ? preferred : (methods[0] ?? null);
    console.info("[widget-config] timing ms", id, {
      widget: widgetMs, geo: geoMs, offer: Date.now() - offerStarted,
      total: Date.now() - started, geoSource: geo.source, methods,
    });

    return widgetJson({
      id: widget.id,
      locale,
      available: methods.length > 0,
      texts,
      consultation: widget.config.consultation,
      paymentMode: widget.config.paymentMode,
      requireName: widget.config.requireName,
      elements: widget.config.elements,
      questionElements: widget.config.questionElements,
      style: widget.config.style,
      kind: widget.catalog?.product_kind ?? "one_time",
      prices: {
        ru: offer.ru,
        int: offer.int ? { amount: offer.int.amount, currency: offer.int.currency } : null,
      },
      methods,
      defaultMethod,
    });
  } catch (error) {
    const res = errorResponse(error);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(widgetCorsHeaders())) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  }
}
