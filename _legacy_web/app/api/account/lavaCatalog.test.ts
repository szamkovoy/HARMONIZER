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

  it("follows every nextPage so a bound offer on a later page stays in the cache", async () => {
    const second = [{
      id: "page-2",
      title: "Second page",
      offers: [{ id: "offer-2", name: "Second", prices: [] }],
    }];
    const third = [{
      id: "fcf3a2e8-132b-4049-bf63-9c796dcda0bb",
      title: "Study Guide (book): \"Yoga: The Art of Change\"",
      offers: [{ id: "4e43fbc1-a37c-43bb-a7eb-e1f8764217c2", name: "Study Guide", prices: [] }],
    }];
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: products,
        nextPage: "https://gate.lava.top/api/v2/products?feedVisibility=ALL&limit=100&beforeCreatedAt=2026-07-18",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: second,
        nextPage: "/api/v2/products?feedVisibility=ALL&limit=100&beforeCreatedAt=2026-06-01",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: third }), { status: 200 }));
    await expect(refreshLavaCatalog(fakeDb() as never)).resolves.toMatchObject({ ok: true, count: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(catalog.row?.products).toEqual([...products, ...second, ...third]);
  });

  it("keeps the previous full catalog when a later page fails", async () => {
    const full = [...products, {
      id: "page-2",
      title: "Second page",
      offers: [{ id: "offer-2", name: "Second", prices: [] }],
    }];
    catalog.row = {
      id: "current",
      products: full,
      fetched_at: "2026-12-30T16:00:00.000Z",
    };
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: products,
        nextPage: "https://gate.lava.top/api/v2/products?feedVisibility=ALL&limit=100&beforeCreatedAt=2026-07-18",
      }), { status: 200 }))
      .mockRejectedValueOnce(new Error("Lava timeout"));
    await expect(refreshLavaCatalog(fakeDb() as never)).resolves.toMatchObject({
      ok: false,
      keptPrevious: true,
    });
    expect(catalog.row?.products).toEqual(full);
    expect(catalog.row?.fetched_at).toBe("2026-12-30T16:00:00.000Z");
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
