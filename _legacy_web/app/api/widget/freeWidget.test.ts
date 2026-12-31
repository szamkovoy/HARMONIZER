import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./[id]/route";
import { POST } from "./[id]/checkout/route";
import { createServiceSupabase } from "../_utils/supabase";
import { sendMarketingEmail } from "../_utils/marketingMail";
import { resolveIpCountry } from "../_utils/ipCountry";
import { WIDGET_LOCALES } from "../../../lib/paymentWidget/copy";

vi.mock("../_utils/supabase", async importOriginal => ({
  ...await importOriginal<typeof import("../_utils/supabase")>(), createServiceSupabase: vi.fn(),
}));
vi.mock("../_utils/marketingMail", async importOriginal => ({
  ...await importOriginal<typeof import("../_utils/marketingMail")>(), sendMarketingEmail: vi.fn(),
}));
vi.mock("../_utils/ipCountry", async importOriginal => ({
  ...await importOriginal<typeof import("../_utils/ipCountry")>(), resolveIpCountry: vi.fn(),
}));

const id = "39b296fb-9142-4967-9570-57ef28aaf702";
const ctx = { params: Promise.resolve({ id }) };
const url = "https://example.test/api/widget/" + id;
const catalogId = "b9de6dea-485c-4474-a45f-00df5a453dc5";
const successUrl = "https://example.test/course";
const input = { email: "Alice@EXAMPLE.test", name: "Alice", method: "free", catalogId, checkoutAttemptId: crypto.randomUUID() };
function submit(overrides = {}) {
  return POST(new Request(url + "/checkout", {
    method: "POST", body: JSON.stringify({ ...input, ...overrides }),
  }), ctx);
}
function setup(mode = "none", result = "reserved", productKind = "free", userId: string | null = "uid") {
  const rpc = vi.fn(async (name: string) => {
    if (name === "reserve_free_widget") return { data: { result, userId } };
    if (name === "apply_free_widget") return { data: {
      mode, subjects: { ru: "Hello {{name}}" }, bodies: { ru: "Material" },
    } };
    throw new Error(name);
  });
  const widget = {
    id, active: true, config: { successUrl }, catalog: { id: catalogId, active: true, amount: 0, product_kind: productKind },
  };
  const createUser = vi.fn(async () => ({ data: { user: { id: "created" } } }));
  const filter = { eq: () => filter, neq: () => filter, is: () => filter };
  const from = vi.fn((table: string) => {
    if (table === "payment_widgets") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: widget }) }) }) };
    if (table === "users" || table === "free_widget_requests") return { update: () => filter };
    throw new Error(table);
  });
  vi.mocked(createServiceSupabase).mockReturnValue({ from, rpc, auth: { admin: { createUser } } } as unknown as ReturnType<typeof createServiceSupabase>);
  return { from, rpc, createUser };
}
describe("free widget server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(sendMarketingEmail).mockResolvedValue({ ok: true, resendId: "mock" });
  });
  it.each(WIDGET_LOCALES)("renders %s without payment options or waiting for geo", async lang => {
    setup();
    vi.mocked(resolveIpCountry).mockReturnValueOnce(new Promise(() => {}));
    const res = await GET(new Request(url + "?lang=" + lang), ctx);
    const data = await res.json();
    expect(data).toMatchObject({ kind: "free", catalogId, available: true, methods: [], locale: lang });
    expect(data.elements.map((e: {type: string}) => e.type)).toEqual(["title","text","name","email","button","footer"]);
    expect(data.texts.button).toBeTruthy();
    if (lang === "ru") expect(data.texts.button).toBe("Получить");
    expect(data.texts).not.toHaveProperty("notice");
    expect(data.texts.retryLabel).toBeTruthy();
    expect(data.successUrl).toBeUndefined();
    expect(data.prices).toBeUndefined();
  });
  it.each(["letter", "automation", "none"])("applies %s exactly once without a contract", async mode => {
    const { rpc, from } = setup(mode);
    const res = await submit({ successUrl: "https://untrusted.test" });
    expect(await res.json()).toEqual({ received: true, successUrl });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(from).not.toHaveBeenCalledWith("payment_contracts");
    expect(sendMarketingEmail).toHaveBeenCalledTimes(mode === "letter" ? 1 : 0);
    if (mode === "letter") expect(sendMarketingEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: "alice@example.test", subject: "Hello Alice", singleAttempt: true,
    }));
  });
  it("leaves a new address unconfirmed until sign-in", async () => {
    const { createUser } = setup("none", "reserved", "free", null);
    expect((await submit()).status).toBe(200);
    expect(createUser).toHaveBeenCalledWith({
      email: "alice@example.test", email_confirm: false, user_metadata: { full_name: "Alice", locale: "ru" },
    });
  });
  it("waits for a pending request instead of issuing another letter", async () => {
    const { rpc } = setup("letter", "pending");
    expect((await submit()).status).toBe(202);
    expect(rpc).toHaveBeenCalledOnce();
    expect(sendMarketingEmail).not.toHaveBeenCalled();
  });
  it("returns a previously recorded success without another send", async () => {
    const { rpc } = setup("letter", "done");
    expect((await submit()).status).toBe(200);
    expect(rpc).toHaveBeenCalledOnce();
    expect(sendMarketingEmail).not.toHaveBeenCalled();
  });
  it("rejects stale config, invalid inputs, bot trap and cross-mode submissions", async () => {
    const { rpc } = setup();
    for (const patch of [{ website: "bot" }, { name: "" }, { email: "bad" }, { catalogId: "old" }, { method: "ru" }]) {
      expect((await submit(patch)).status).toBeGreaterThanOrEqual(400);
    }
    expect(rpc).not.toHaveBeenCalled();
    const paid = setup("none", "reserved", "one_time");
    expect((await submit()).status).toBe(409);
    expect(paid.rpc).not.toHaveBeenCalled();
  });
  it("does not claim success after a failed letter", async () => {
    setup("letter");
    vi.mocked(sendMarketingEmail).mockResolvedValue({ ok: false, detail: "test" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try { expect((await submit()).status).toBe(409); } finally { spy.mockRestore(); }
  });
});
