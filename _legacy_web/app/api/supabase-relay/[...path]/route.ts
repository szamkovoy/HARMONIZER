/**
 * Relay for mobile Supabase traffic on networks where *.supabase.co (Cloudflare)
 * is throttled (RKN/TSPU on RU consumer networks, observed 2026-12-16: auth
 * refresh and REST hangs minutes while the same phone reaches this API fine).
 *
 * The RN app probes Supabase directly first (services/netPath.ts). Foreign
 * users and VPN users never touch this route — direct Supabase answers fast.
 * When the direct path is unhealthy, the app rewrites Supabase URLs to
 * `<api-origin>/api/supabase-relay/<path>`; the api-origin itself is direct
 * Vercel when reachable, else the REG.RU proxy `harmonizer.zamkovoi.yoga`.
 *
 * Contract: forwards method, query, body and client headers (Authorization,
 * apikey, accept-profile, prefer, …) to our Supabase origin and streams the
 * response back. Only `/auth/v1/*`, `/rest/v1/*`, `/storage/v1/*` are allowed —
 * this is a narrow pipe for our own app, not an open proxy. Tokens transit
 * TLS like on the direct path; nothing is logged or cached here.
 *
 * Realtime (wss) and storage public URLs consumed by <Image> are NOT relayed
 * (phase 2 candidates); SDK calls that go through global.fetch are.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UPSTREAM_TIMEOUT_MS = 45_000;
const TOKEN_UPSTREAM_TIMEOUT_MS = 18_000;

const SUPABASE_ORIGIN = (
  process.env.SUPABASE_URL ??
  process.env.NEXT_PUBLIC_SUPABASE_URL ??
  ""
).trim().replace(/\/+$/, "");

const ALLOWED_PREFIXES = ["/auth/v1/", "/rest/v1/", "/storage/v1/"] as const;

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
]);

function relayResponse(body: BodyInit | null, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(body, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-hz-supabase-relay": "vercel",
      ...extraHeaders,
    },
  });
}

async function relay(request: Request): Promise<Response> {
  if (!SUPABASE_ORIGIN) {
    return relayResponse(JSON.stringify({ error: "relay_not_configured" }), 503);
  }

  const incoming = new URL(request.url);
  const apiAt = incoming.pathname.indexOf("/api/supabase-relay/");
  const subPath = apiAt >= 0 ? incoming.pathname.slice(apiAt + "/api/supabase-relay".length) : "/";
  if (!ALLOWED_PREFIXES.some((prefix) => subPath.startsWith(prefix))) {
    return relayResponse(JSON.stringify({ error: "not_found" }), 404);
  }

  // Our app always sends `apikey` (SDK) — this keeps the relay from being a
  // keyless generic pipe. The anon key is public anyway; same trust level as hz-proxy.
  const hasApikey = request.headers.has("apikey") || request.headers.has("authorization");
  if (!hasApikey) {
    return relayResponse(JSON.stringify({ error: "missing_apikey" }), 403);
  }

  const headers = new Headers();
  for (const [name, value] of request.headers.entries()) {
    const lower = name.toLowerCase();
    if (HOP_BY_HOP.has(lower)) continue;
    headers.set(name, value);
  }

  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();

  const target = SUPABASE_ORIGIN + subPath + (incoming.search || "");
  const isTokenRequest = subPath === "/auth/v1/token" && request.method === "POST";
  let upstream: Response;
  let responseBody: BodyInit | null;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(isTokenRequest ? TOKEN_UPSTREAM_TIMEOUT_MS : UPSTREAM_TIMEOUT_MS),
    });
    // Send a token status only once the entire (small) response was received.
    responseBody = isTokenRequest && upstream.body ? await upstream.arrayBuffer() : upstream.body;
  } catch {
    return relayResponse(JSON.stringify({ error: "upstream_unreachable" }), 502);
  }

  const responseHeaders = new Headers();
  for (const [name, value] of upstream.headers.entries()) {
    const lower = name.toLowerCase();
    // Node fetch already decoded this body. A stale encoding makes the
    // downstream client try to decompress the decoded bytes a second time.
    if (HOP_BY_HOP.has(lower) || lower === "content-encoding") continue;
    if (
      lower === "content-type" &&
      !value.includes("charset=") &&
      (value.startsWith("application/json") || value.startsWith("text/"))
    ) {
      // Raw JSON opened in a mobile browser otherwise renders Cyrillic as mojibake
      // (same convention as supabase/functions/hz-proxy).
      responseHeaders.set(name, `${value}; charset=utf-8`);
      continue;
    }
    responseHeaders.set(name, value);
  }
  responseHeaders.set("cache-control", "no-store");
  responseHeaders.set("x-hz-supabase-relay", "vercel");

  return new Response(responseBody, { status: upstream.status, headers: responseHeaders });
}

export async function GET(request: Request): Promise<Response> {
  return relay(request);
}

export async function HEAD(request: Request): Promise<Response> {
  return relay(request);
}

export async function POST(request: Request): Promise<Response> {
  return relay(request);
}

export async function PUT(request: Request): Promise<Response> {
  return relay(request);
}

export async function PATCH(request: Request): Promise<Response> {
  return relay(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return relay(request);
}
