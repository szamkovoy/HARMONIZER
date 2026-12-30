import { describe, expect, it, vi } from "vitest";
import { createServiceSupabase } from "../../_utils/supabase";
import { POST } from "./route";
import { PATCH } from "./[id]/route";

vi.mock("../../_utils/supabase", async importOriginal => ({
  ...await importOriginal<typeof import("../../_utils/supabase")>(),
  createServiceSupabase: vi.fn(), requireAdmin: vi.fn(),
}));

function fixture(currentKind = "free", trigger = "manual") {
  const write = vi.fn();
  const from = (table: string) => {
    const current = table === "email_automations" ? { id: "a", trigger_type: trigger, is_active: true }
      : { product_kind: currentKind, after_pay_mode: "none" };
    const persist = (row: unknown) => { write(row); return query(row); };
    const query = (row: unknown) => {
      const chain = {
        eq: () => chain, select: () => chain, insert: persist, update: persist,
        limit: async () => ({ data: [{ id: "step" }] }), maybeSingle: async () => ({ data: row }),
      };
      return chain;
    };
    return query(current);
  };
  vi.mocked(createServiceSupabase).mockReturnValue({ from } as unknown as ReturnType<typeof createServiceSupabase>);
  return write;
}
function request(fields: Record<string, unknown>, method = "POST") {
  return new Request("https://example.test/api/admin/payment-catalog", {
    method, body: JSON.stringify({ title: "Test", ...fields }),
  });
}
const ctx = { params: Promise.resolve({ id: "product" }) };
describe("product editor", () => {
  it("creates distinct free materials without payment fields", async () => {
    const write = fixture();
    for (let i=0; i<2; i++) expect((await POST(request({}))).status).toBe(200);
    expect(write).toHaveBeenCalledWith(expect.objectContaining({
      amount: 0, tier: "free", provider: "free", product_kind: "free", after_pay_mode: "none",
    }));
    expect(write.mock.calls[0][0].product_ref).not.toEqual(write.mock.calls[1][0].product_ref);
  });
  it("allows manual chains and complete single letters", async () => {
    const write = fixture();
    expect((await POST(request({ after_pay_mode: "automation", automation_id: "a" }))).status).toBe(200);
    expect((await PATCH(request({ after_pay_mode: "letter", letter_subject_i18n: { ru: "Тема" },
      letter_body_i18n: { ru: "Текст" } }, "PATCH"), ctx)).status).toBe(200);
    expect(write).toHaveBeenCalledTimes(2);
  });
  it("refuses course enrollments, incomplete letters and paid data", async () => {
    const write = fixture("free", "course");
    for (const fields of [{ after_pay_mode: "automation", automation_id: "a" }, { after_pay_mode: "letter" },
      { amount: 5 }, { lava_offer_id: "offer" }, { webinar_credits: 1 }]) {
      expect((await POST(request(fields))).status).toBe(400);
    }
    expect(write).not.toHaveBeenCalled();
  });
  it("keeps positive prices and the existing fulfillment modes for paid items", async () => {
    const write = fixture("one_time");
    for (const fields of [{ amount: 0 }, { after_pay_mode: "none" }]) {
      expect((await PATCH(request(fields, "PATCH"), ctx)).status).toBe(400);
    }
    expect(write).not.toHaveBeenCalled();
    expect((await PATCH(request({ amount: 123 }, "PATCH"), ctx)).status).toBe(200);
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ amount: 123 }));
  });
});
