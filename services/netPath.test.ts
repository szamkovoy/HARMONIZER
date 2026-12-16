import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Выбор сетевого пути (services/netPath.ts): прямой Vercel/Supabase против
 * РФ-relay. Прямой путь подтверждается пробой; при душении Cloudflare из РФ
 * Supabase-запросы переписываются на `<api-origin>/api/supabase-relay/*`.
 */

const DIRECT = "https://harmonizer-ten.example.com";
const RELAY = "https://harmonizer-proxy.example.com";
const SB = "https://ref.example.supabase.co";

type NetPathModule = typeof import("./netPath");

async function importNetPath(opts: { apiOk: boolean; sbOk: boolean }): Promise<NetPathModule> {
  vi.resetModules();
  vi.stubEnv("EXPO_PUBLIC_API_DIRECT_URL", DIRECT);
  vi.stubEnv("EXPO_PUBLIC_COMMUNICATOR_API_URL", RELAY);
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", SB);

  const fetchMock = vi.fn(async (input: unknown): Promise<Response> => {
    const url = String(input);
    if (url.startsWith(`${DIRECT}/api/health`) && !opts.apiOk) {
      throw new Error("network fail");
    }
    if (url.startsWith(`${SB}/auth/v1/health`) && !opts.sbOk) {
      throw new Error("network fail");
    }
    return new Response("{}", { status: opts.sbOk ? 200 : 401 });
  });
  vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

  const mod = await import("./netPath");
  mod.__resetNetPathForTests();
  return mod;
}

async function settleProbe(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 10));
  await new Promise((resolve) => setTimeout(resolve, 10));
}

describe("netPath", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("до пробы — сегодняшнее поведение: API через REG.RU-прокси, Supabase напрямую", async () => {
    const mod = await importNetPath({ apiOk: true, sbOk: true });

    expect(mod.getDirectApiOrigin()).toBeNull();
    expect(mod.getApiOrigin()).toBe(RELAY);
    expect(mod.shouldRelaySupabase()).toBe(false);
    expect(mod.rewriteSupabaseUrl(`${SB}/rest/v1/users`)).toBe(`${SB}/rest/v1/users`);
  });

  it("оба прямых пути живы — всё напрямую (зарубежные и VPN)", async () => {
    const mod = await importNetPath({ apiOk: true, sbOk: true });
    mod.ensureNetPathProbed();
    await settleProbe();

    expect(mod.getDirectApiOrigin()).toBe(DIRECT);
    expect(mod.getApiOrigin()).toBe(DIRECT);
    expect(mod.shouldRelaySupabase()).toBe(false);
    expect(mod.getSupabaseRelayBaseUrl()).toBe(`${DIRECT}/api/supabase-relay`);
  });

  it("РФ без VPN: оба пути мертвы — API через прокси, Supabase через реле", async () => {
    const mod = await importNetPath({ apiOk: false, sbOk: false });
    mod.ensureNetPathProbed();
    await settleProbe();

    expect(mod.getDirectApiOrigin()).toBeNull();
    expect(mod.getApiOrigin()).toBe(RELAY);
    expect(mod.shouldRelaySupabase()).toBe(true);
    expect(mod.getSupabaseRelayBaseUrl()).toBe(`${RELAY}/api/supabase-relay`);

    const url = `${SB}/auth/v1/token?grant_type=refresh_token`;
    expect(mod.rewriteSupabaseUrl(url)).toBe(`${RELAY}/api/supabase-relay/auth/v1/token?grant_type=refresh_token`);
    expect(mod.rewriteSupabaseUrl("https://other.example.com/rest/v1/x")).toBe("https://other.example.com/rest/v1/x");
  });

  it("Supabase мёртв, API жив — реле уходит через прямой Vercel", async () => {
    const mod = await importNetPath({ apiOk: true, sbOk: false });
    mod.ensureNetPathProbed();
    await settleProbe();

    expect(mod.getApiOrigin()).toBe(DIRECT);
    expect(mod.shouldRelaySupabase()).toBe(true);
    expect(mod.getSupabaseRelayBaseUrl()).toBe(`${DIRECT}/api/supabase-relay`);
  });

  it("реактивно: сбой прямого запроса включает реле, успех — выключает", async () => {
    const mod = await importNetPath({ apiOk: true, sbOk: true });

    mod.markSupabaseFetchFailed();
    expect(mod.shouldRelaySupabase()).toBe(true);
    expect(mod.rewriteSupabaseUrl(`${SB}/rest/v1/users`)).toBe(`${RELAY}/api/supabase-relay/rest/v1/users`);

    mod.markSupabaseFetchSucceeded();
    expect(mod.shouldRelaySupabase()).toBe(false);
    expect(mod.rewriteSupabaseUrl(`${SB}/rest/v1/users`)).toBe(`${SB}/rest/v1/users`);
  });

  it("возврат из фона сбрасывает состояние (переключили VPN)", async () => {
    const mod = await importNetPath({ apiOk: false, sbOk: false });
    mod.ensureNetPathProbed();
    await settleProbe();
    expect(mod.shouldRelaySupabase()).toBe(true);

    mod.onAppForeground();
    expect(mod.getDirectApiOrigin()).toBeNull(); // снова «неизвестно» до пробы
  });

  it("probe помнит результат и не фетчит зря (TTL здорового пути)", async () => {
    const mod = await importNetPath({ apiOk: true, sbOk: true });
    mod.ensureNetPathProbed();
    await settleProbe();
    const fetchCalls = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.length;

    mod.ensureNetPathProbed();
    mod.ensureNetPathProbed();
    expect((globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(fetchCalls);
  });
});
