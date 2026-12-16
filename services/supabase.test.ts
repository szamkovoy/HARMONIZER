import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("react-native-url-polyfill/auto", () => ({}));
vi.mock("./runtimeDiagnostics", () => ({ logRuntimeEvent: vi.fn() }));
vi.mock("./supabase-auth-console-filter", () => ({}));

const SUPABASE = "https://fixture.supabase.co";
const DIRECT_API = "https://api.fixture.test";
const PROXY = "https://proxy.fixture.test";
const TOKEN_PATH = "/auth/v1/token?grant_type=refresh_token";

async function startWithExpiredSession(directSupabaseWorks: boolean) {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", SUPABASE);
  vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "fixture-key");
  vi.stubEnv("EXPO_PUBLIC_API_DIRECT_URL", DIRECT_API);
  vi.stubEnv("EXPO_PUBLIC_COMMUNICATOR_API_URL", PROXY);

  const session = {
    access_token: "fixture-old-access",
    refresh_token: "fixture-old-refresh",
    token_type: "bearer",
    expires_in: 3_600,
    expires_at: Math.floor(Date.now() / 1000) - 1,
    user: { id: "fixture-user" },
  };
  const storage = new Map([["sb-fixture-auth-token", JSON.stringify(session)]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });

  const rotated = {
    ...session,
    access_token: "fixture-new-access",
    refresh_token: "fixture-new-refresh",
    expires_at: session.expires_at + 3_600,
  };
  const tokenUrl = directSupabaseWorks ? SUPABASE + TOKEN_PATH : PROXY + "/api/supabase-relay" + TOKEN_PATH;
  const profileOrigin = directSupabaseWorks ? SUPABASE : PROXY + "/api/supabase-relay";
  const tokenRequests = vi.fn<(signal: AbortSignal | null | undefined) => void>();
  const fetchMock = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
    if (url === tokenUrl) {
      tokenRequests(init?.signal);
      if (!directSupabaseWorks) await new Promise((resolve) => setTimeout(resolve, 10_000));
      return Response.json(rotated);
    }
    if (url.startsWith(profileOrigin + "/rest/v1/users?")) return Response.json([{ id: rotated.user.id }]);
    if (url === SUPABASE + "/auth/v1/health" && directSupabaseWorks) return new Response(null, { status: 200 });
    if (url === SUPABASE + "/auth/v1/health" || url === DIRECT_API + "/api/health") {
      // Simulate a connection that reports neither a response nor an abort.
      return new Promise(() => {});
    }
    throw new Error(`Unexpected fixture URL: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const { getSupabaseAccessToken, requireSupabase } = await import("./supabase");
  const authEvent = vi.fn();
  const client = requireSupabase();
  const { data: { subscription } } = client.auth.onAuthStateChange(authEvent);
  return { authEvent, client, fetchMock, getSupabaseAccessToken, rotated, subscription, tokenRequests };
}

describe("Supabase cold start", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the relay first, accepts a response beyond 8s and shares the restored session", async () => {
    const { authEvent, client, fetchMock, getSupabaseAccessToken, rotated, subscription, tokenRequests } =
      await startWithExpiredSession(false);
    try {
      const accessTokens = Promise.all([getSupabaseAccessToken(), getSupabaseAccessToken()]);
      await vi.advanceTimersByTimeAsync(2_499);
      expect(tokenRequests).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(tokenRequests).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(10_000);

      expect(tokenRequests.mock.calls[0][0]?.aborted).toBe(false);
      expect(authEvent).toHaveBeenCalledWith("INITIAL_SESSION", expect.objectContaining(rotated));
      expect(fetchMock.mock.calls.some(([url]) => url === SUPABASE + TOKEN_PATH)).toBe(false);
      await expect(accessTokens).resolves.toEqual([rotated.access_token, rotated.access_token]);
      const { data, error } = await client.from("users").select("id").eq("id", rotated.user.id).maybeSingle();
      expect(error).toBeNull();
      expect(data).toEqual({ id: rotated.user.id });
      expect(tokenRequests).toHaveBeenCalledTimes(1);
    } finally {
      subscription.unsubscribe();
    }
  });

  it("restores directly without waiting for the pending Vercel probe", async () => {
    const { authEvent, fetchMock, rotated, subscription, tokenRequests } = await startWithExpiredSession(true);
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(authEvent).toHaveBeenCalledWith("INITIAL_SESSION", expect.objectContaining(rotated));
      expect(tokenRequests).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls.some(([url]) => url.startsWith(PROXY))).toBe(false);
    } finally {
      subscription.unsubscribe();
    }
  });
});
