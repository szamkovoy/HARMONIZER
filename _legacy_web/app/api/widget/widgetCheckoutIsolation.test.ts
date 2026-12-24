import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./[id]/checkout/route";
import { createServiceSupabase } from "../_utils/supabase";
import { resolveIpCountry } from "../_utils/ipCountry";
import { createYookassaPayment } from "../account/yookassa";
import { findLavaOffer, createLavaOneTimeInvoice } from "../account/lava";
import { userIdFromContact } from "../account/widgetFulfillment";

vi.mock("../_utils/supabase", async (importOriginal) => ({
  ...await importOriginal<typeof import("../_utils/supabase")>(),
  createServiceSupabase: vi.fn(),
}));
vi.mock("../_utils/ipCountry", async (importOriginal) => ({
  ...await importOriginal<typeof import("../_utils/ipCountry")>(),
  resolveIpCountry: vi.fn(),
}));
vi.mock("../account/lava", async (importOriginal) => ({
  ...await importOriginal<typeof import("../account/lava")>(),
  findLavaOffer: vi.fn(),
  createLavaOneTimeInvoice: vi.fn(),
}));
vi.mock("../account/yookassa", async (importOriginal) => ({
  ...await importOriginal<typeof import("../account/yookassa")>(),
  createYookassaPayment: vi.fn(),
}));
vi.mock("../account/widgetFulfillment", async (importOriginal) => ({
  ...await importOriginal<typeof import("../account/widgetFulfillment")>(),
  userIdFromContact: vi.fn(),
}));

const id = "c4a91e70-2b58-4d3f-8e16-7a0c9f2d5b41";
const widget = {
  id, title: "Test", active: true, config: { paymentMode: "choice" },
  catalog: {
    id: "catalog", tier: "talk_30", amount: 3000, currency: "RUB",
    title: "Test", description: null, product_kind: "one_time",
    lava_offer_id: "offer", product_ref: "", active: true,
  },
};

function fakeDatabase() {
  const insert = vi.fn().mockResolvedValue({ error: null });
  const update = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }));
  const from = vi.fn((table: string) => {
    if (table === "payment_widgets") {
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: widget, error: null }) }) }) };
    }
    if (table === "payment_contracts") {
      const count = { eq: () => count, gte: async () => ({ count: 0, error: null }) };
      return { select: () => count, insert, update };
    }
    throw new Error("Unexpected table");
  });
  vi.mocked(createServiceSupabase).mockReturnValue({ from } as unknown as ReturnType<typeof createServiceSupabase>);
  return { insert, update };
}

function request(method: string) {
  return new Request("https://example.test/api/widget/" + id + "/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ method, email: "buyer@example.com", name: "Test", lang: "ru", pageUrl: "https://example.com/sovet/" }),
  });
}

describe("checkout routes do not depend on the unused payment gateway", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("PAYMENT_YOOKASSA_ENABLED", "true");
    vi.stubEnv("PAYMENT_LAVATOP_ENABLED", "true");
    vi.stubEnv("ACCOUNT_CABINET_SECRET", "test-only-signing-secret");
    vi.mocked(resolveIpCountry).mockRejectedValue(new Error("geo unavailable"));
    vi.mocked(findLavaOffer).mockRejectedValue(new Error("Lava unavailable"));
    vi.mocked(userIdFromContact).mockResolvedValue(null);
    vi.mocked(createYookassaPayment).mockResolvedValue({
      payment: { id: "mock-payment" }, confirmationUrl: "https://example.com/mock-payment",
    } as Awaited<ReturnType<typeof createYookassaPayment>>);
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("creates only a mocked YooKassa invoice when the buyer chooses RUB, even with geo and Lava down", async () => {
    const db = fakeDatabase();
    const result = await POST(request("ru"), { params: Promise.resolve({ id }) });
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ paymentUrl: "https://example.com/mock-payment" });
    expect(resolveIpCountry).not.toHaveBeenCalled();
    expect(findLavaOffer).not.toHaveBeenCalled();
    expect(createLavaOneTimeInvoice).not.toHaveBeenCalled();
    expect(createYookassaPayment).toHaveBeenCalledOnce();
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ provider: "yookassa", currency: "RUB", amount: 3000 }));
  });

  it("rejects international checkout for a confirmed Russian IP before creating a contract", async () => {
    const db = fakeDatabase();
    vi.mocked(resolveIpCountry).mockResolvedValue({ country: "RU", source: "vercel" });
    const result = await POST(request("int"), { params: Promise.resolve({ id }) });
    expect(result.status).toBe(409);
    expect(findLavaOffer).not.toHaveBeenCalled();
    expect(createYookassaPayment).not.toHaveBeenCalled();
    expect(createLavaOneTimeInvoice).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });
});
