import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  findLavaOffer,
  isLavaCatalogCurrent,
  LavaCatalogUnavailableError,
  listLavaProducts,
  refreshLavaCatalog,
} from "./lava";

const catalog = vi.hoisted(() => ({
  row: null as null | {
    id: string;
    products: unknown;
    fetched_at: string | null;
    last_attempt_at?: string | null;
    last_error?: string | null;
  },
}));

vi.mock("../_utils/supabase", () => ({
  createServiceSupabase: () => fakeDb(),
}));

function fakeDb() {
  return {
    from(table: string) {
      if (table !== "lava_product_catalog") throw new Error(`unexpected table ${table}`);
      const query = {
        select() { return query; },
        eq() { return query; },
        async maybeSingle() {
          return { data: catalog.row, error: null };
        },
        async upsert(row: typeof catalog.row) {
          catalog.row = { ...(catalog.row ?? { id: "current", products: [], fetched_at: null }), ...row };
          return { error: null };
        },
        update(patch: Record<string, unknown>) {
          return {
            async eq() {
              if (catalog.row) catalog.row = { ...catalog.row, ...patch };
              return { error: null };
            },
          };
        },
        async insert(row: typeof catalog.row) {
          catalog.row = row;
          return { error: null };
        },
      };
      return query;
    },
  };
}

const products = [{
  id: "product",
  title: "Talk",
  offers: [{ id: "offer", name: "Offer", prices: [{ currency: "EUR", amount: 30, periodicity: "ONE_TIME" }] }],
}];

describe("shared Lava catalog cache", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    process.env.LAVATOP_API_KEY = "test-key";
    catalog.row = null;
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("treats a refresh as current for 12 minutes", () => {
    const fetchedAt = "2026-12-23T00:00:00.000Z";
    const start = Date.parse(fetchedAt);
    expect(isLavaCatalogCurrent(fetchedAt, start + 12 * 60 * 1000)).toBe(true);
    expect(isLavaCatalogCurrent(fetchedAt, start + 12 * 60 * 1000 + 1)).toBe(false);
    expect(isLavaCatalogCurrent(null)).toBe(false);
  });

  it("cold start reads an empty cache and does not call Lava", async () => {
    await expect(listLavaProducts()).rejects.toBeInstanceOf(LavaCatalogUnavailableError);
    await expect(findLavaOffer("offer")).rejects.toBeInstanceOf(LavaCatalogUnavailableError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("serves a current shared catalog without calling Lava", async () => {
    catalog.row = {
      id: "current",
      products,
      fetched_at: new Date().toISOString(),
    };
    await expect(listLavaProducts({ fresh: true })).resolves.toEqual(products);
    await expect(findLavaOffer("offer")).resolves.toMatchObject({ offer: { id: "offer" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not present an expired catalog as current", async () => {
    catalog.row = {
      id: "current",
      products,
      fetched_at: new Date(Date.now() - 13 * 60 * 1000).toISOString(),
    };
    await expect(findLavaOffer("offer")).rejects.toBeInstanceOf(LavaCatalogUnavailableError);
    expect(catalog.row.products).toEqual(products);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stores a successful refresh and keeps the previous row when Lava fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ items: products }), { status: 200 }));
    await expect(refreshLavaCatalog(fakeDb() as never)).resolves.toMatchObject({ ok: true, count: 1 });
    expect(catalog.row?.fetched_at).toBeTruthy();
    const keptAt = catalog.row?.fetched_at;
    const keptProducts = catalog.row?.products;

    fetchMock.mockRejectedValueOnce(new Error("Lava timeout"));
    await expect(refreshLavaCatalog(fakeDb() as never)).resolves.toMatchObject({
      ok: false,
      keptPrevious: true,
    });
    expect(catalog.row?.fetched_at).toBe(keptAt);
    expect(catalog.row?.products).toEqual(keptProducts);
    expect(catalog.row?.last_error).toContain("Lava timeout");
  });
});
