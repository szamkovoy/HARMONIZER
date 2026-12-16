import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Relay Supabase-трафика мобильного клиента на сетях, где *.supabase.co
 * (Cloudflare) душится. Разрешены только /auth/v1, /rest/v1, /storage/v1;
 * чужие хосты недоступны, ответ стримится как есть.
 */

const SB = "https://ref.example.supabase.co";
const APP = "https://harmonizer-ten.example.com";

type RouteModule = typeof import("./route");

async function importRoute(): Promise<RouteModule> {
  vi.resetModules();
  vi.stubEnv("SUPABASE_URL", SB);
  return import("./route");
}

describe("supabase-relay route", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async (): Promise<Response> => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("пересылает auth refresh: путь, query, метод, заголовки и тело", async () => {
    const mod = await importRoute();
    const request = new Request(
      `${APP}/api/supabase-relay/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: {
          apikey: "anon-key",
          authorization: "Bearer access",
          "content-type": "application/json",
        },
        body: JSON.stringify({ refresh_token: "r" }),
      },
    );

    const res = await mod.POST(request);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-hz-supabase-relay")).toBe("vercel");
    expect(res.headers.get("cache-control")).toBe("no-store");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${SB}/auth/v1/token?grant_type=refresh_token`);
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers as HeadersInit);
    expect(headers.get("apikey")).toBe("anon-key");
    expect(headers.get("authorization")).toBe("Bearer access");
    expect(JSON.parse(new TextDecoder().decode(init.body as ArrayBuffer))).toEqual({ refresh_token: "r" });
  });

  it("разрешает только auth/rest/storage — остальное 404", async () => {
    const mod = await importRoute();
    const res = await mod.GET(new Request(`${APP}/api/supabase-relay/anything/else`, { headers: { apikey: "k" } }));
    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("убирает кодировку и длину с уже распакованного auth-ответа Node fetch", async () => {
    const session = { access_token: "fixture-access", refresh_token: "fixture-refresh" };
    fetchMock.mockResolvedValue(new Response(JSON.stringify(session), {
      headers: {
        "content-type": "application/json",
        "content-encoding": "gzip",
        "content-length": "500",
      },
    }));
    const mod = await importRoute();
    const res = await mod.POST(new Request(`${APP}/api/supabase-relay/auth/v1/token`, {
      method: "POST",
      headers: { apikey: "fixture-key" },
      body: "{}",
    }));

    expect(res.status).toBe(200);
    expect(res.headers.has("content-encoding")).toBe(false);
    expect(res.headers.has("content-length")).toBe(false);
    expect(await res.json()).toEqual(session);
  });

  it("возвращает 502, если тело токена оборвалось после получения заголовков", async () => {
    fetchMock.mockResolvedValue(new Response(new ReadableStream({
      start(controller) {
        controller.error(new Error("truncated body"));
      },
    })));
    const mod = await importRoute();
    const res = await mod.POST(new Request(`${APP}/api/supabase-relay/auth/v1/token`, {
      method: "POST",
      headers: { apikey: "fixture-key" },
      body: "{}",
    }));

    expect(res.status).toBe(502);
  });

  it("без apikey/Authorization — 403 (не открытый прокси)", async () => {
    const mod = await importRoute();
    const res = await mod.GET(new Request(`${APP}/api/supabase-relay/rest/v1/users`));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("upstream недоступен — 502, не 500 с чужим телом", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("upstream dead");
      }) as unknown as typeof fetch,
    );
    const mod = await importRoute();
    const res = await mod.GET(new Request(`${APP}/api/supabase-relay/rest/v1/users`, { headers: { apikey: "k" } }));
    expect(res.status).toBe(502);
  });

  it("статус и заголовки ответа Supabase возвращаются клиенту как есть", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ message: "No API key found in request" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          }),
      ) as unknown as typeof fetch,
    );
    const mod = await importRoute();
    const res = await mod.GET(new Request(`${APP}/api/supabase-relay/rest/v1/`, { headers: { apikey: "k" } }));
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
  });
});
