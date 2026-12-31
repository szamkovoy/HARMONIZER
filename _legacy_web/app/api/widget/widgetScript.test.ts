import { webcrypto } from "node:crypto";
import { getWidgetEditableDefaults, WIDGET_LOCALES } from "../../../lib/paymentWidget/copy";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";

const source = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../public/widget.js"),
  "utf8",
);

function boot(href: string) {
  const replaced: string[] = [];
  const history = {
    state: { kept: true },
    replaceState(state: unknown, _title: string, next: string) {
      replaced.push(next);
      this.state = state as { kept: boolean };
      window.location.href = next;
    },
  };
  const document = {
    currentScript: null,
    readyState: "complete",
    addEventListener() {},
    querySelectorAll() {
      return [];
    },
  };
  const window = {
    history,
    location: { href },
    navigator: { language: "ru", languages: ["ru"] },
    document,
  } as unknown as Window & { __hzPaidReturnId?: string | null; __hzUnpaidReturnId?: string | null };
  const context = createContext({
    window,
    document,
    navigator: window.navigator,
    history,
    URL,
    Intl,
  });
  runInContext(source, context);
  return {
    replaced,
    paidId: window.__hzPaidReturnId,
    unpaidId: window.__hzUnpaidReturnId,
    state: history.state,
    reload() {
      runInContext(source, context);
    },
  };
}

describe("widget paid return", () => {
  it("shows thanks for this load only and drops hz_paid from the address", () => {
    const page = boot("https://site.ru/landing?utm=1&hz_paid=w1#form");
    expect(page.paidId).toBe("w1");
    expect(page.replaced).toEqual(["https://site.ru/landing?utm=1#form"]);
    expect(page.state).toEqual({ kept: true });

    page.reload();
    expect(page.paidId).toBe("w1");
    expect(page.replaced).toEqual(["https://site.ru/landing?utm=1#form"]);
  });

  it("leaves a page without hz_paid on the payment form", () => {
    const page = boot("https://site.ru/landing?utm=1#form");
    expect(page.paidId).toBeNull();
    expect(page.replaced).toEqual([]);
  });

  it("drops a lone hz_paid parameter without a trailing question mark", () => {
    const page = boot("https://site.ru/landing?hz_paid=w1");
    expect(page.replaced).toEqual(["https://site.ru/landing"]);
  });

  it("remembers hz_unpaid for this load and drops it from the address", () => {
    const page = boot("https://site.ru/landing?utm=1&hz_unpaid=w1#form");
    expect(page.unpaidId).toBe("w1");
    expect(page.replaced).toEqual(["https://site.ru/landing?utm=1#form"]);
  });
});

type MiniNode = {
  tag: string;
  src?: string;
  innerHTML: string;
  replaceChildren: (...children: MiniNode[]) => void;
  setPointerCapture: () => void;
  removeAttribute: (key: string) => void;
  pause: () => void;
  load: () => void;
  className: string;
  textContent: string;
  children: MiniNode[];
  attrs: Record<string, string>;
  style: { display: string };
  shadow: MiniNode | null;
  listeners: Record<string, Array<(ev?: unknown) => void>>;
  value: string;
  disabled: boolean;
  classList: { add: (name: string) => void; remove: (name: string) => void };
  setAttribute: (key: string, value: string) => void;
  appendChild: (child: MiniNode) => MiniNode;
  removeChild: (child: MiniNode) => void;
  firstChild: MiniNode | null;
  addEventListener: (type: string, fn: (ev?: unknown) => void) => void;
  attachShadow: () => MiniNode;
  shadowRoot: MiniNode | null;
};

function miniNode(tag: string): MiniNode {
  const node = {
    tag,
    className: "",
    textContent: "",
    children: [] as MiniNode[],
    attrs: {} as Record<string, string>,
    style: { display: "" },
    shadow: null as MiniNode | null,
    listeners: {} as Record<string, Array<(ev?: unknown) => void>>,
    value: "",
    disabled: false,
  };
  const self = node as MiniNode;
  self.classList = {
    add(name: string) {
      self.className = `${self.className} ${name}`.trim();
    },
    remove(name: string) {
      self.className = self.className.split(/\s+/).filter((part) => part !== name).join(" ");
    },
  };
  self.replaceChildren = (...children) => { self.children = children; };
  self.setPointerCapture = () => {};
  self.removeAttribute = (key) => { delete self.attrs[key]; };
  self.pause = () => {};
  self.load = () => {};
  self.setAttribute = (key, value) => {
    self.attrs[key] = value;
  };
  self.appendChild = (child) => {
    self.children.push(child);
    return child;
  };
  self.removeChild = (child) => {
    self.children = self.children.filter((item) => item !== child);
  };
  Object.defineProperty(self, "firstChild", { get: () => self.children[0] ?? null });
  self.addEventListener = (type, fn) => {
    (self.listeners[type] ??= []).push(fn);
  };
  self.attachShadow = () => {
    self.shadow = miniNode("#shadow");
    return self.shadow;
  };
  Object.defineProperty(self, "shadowRoot", { get: () => self.shadow });
  return self;
}

function buttonClasses(host: MiniNode): string[] {
  const classes: string[] = [];
  const walk = (node: MiniNode | null) => {
    if (!node) return;
    if (node.tag === "button") classes.push(node.className);
    node.children.forEach(walk);
    walk(node.shadow);
  };
  walk(host);
  return classes;
}

function methodLabels(host: MiniNode): string[] {
  const labels: string[] = [];
  const walk = (node: MiniNode | null) => {
    if (!node) return;
    if (node.className === "method" || node.className.startsWith("method ")) {
      const span = node.children.find((child) => child.tag === "span");
      labels.push(span?.textContent ?? "");
    }
    node.children.forEach(walk);
    walk(node.shadow);
  };
  walk(host);
  return labels;
}

function renderMethods(data: Record<string, unknown>, applePay: boolean, previewStep?: "question" | "payment") {
  const document = {
    currentScript: null,
    readyState: "complete",
    addEventListener() {},
    querySelectorAll() {
      return [];
    },
    createElement: (tag: string) => miniNode(tag),
    createTextNode: (text: string) => {
      const node = miniNode("#text");
      node.textContent = String(text);
      return node;
    },
  };
  const window = {
    history: { state: null, replaceState() {} },
    location: { href: "https://site.ru/landing" },
    navigator: { language: "ru", languages: ["ru"] },
    document,
    addEventListener() {},
    removeEventListener() {},
    ApplePaySession: applePay ? { canMakePayments: () => true } : undefined,
  };
  const context = createContext({
    window,
    document,
    navigator: window.navigator,
    history: window.history,
    URL,
    Intl,
  });
  runInContext(source, context);
  const host = miniNode("div");
  (window as { HarmonizerWidget?: { render: (host: MiniNode, data: unknown, opts: unknown) => void } }).HarmonizerWidget?.render(
    host,
    data,
    { preview: true, previewStep },
  );
  return host;
}

const METHOD_DATA = {
  id: "w1",
  locale: "ru",
  available: true,
  methods: ["ru", "int"],
  defaultMethod: "ru",
  paymentMode: "choice",
  kind: "one_time",
  prices: {
    ru: { amount: 3000, currency: "RUB" },
    int: { amount: 30, currency: "EUR" },
  },
  texts: { methodRu: "Российская карта", methodInt: "Международная карта" },
  elements: [{ type: "method", visible: true }],
  style: {},
};

describe("widget payment method rows", () => {
  it("uses the international card initially and switches the price to RUB on request", () => {
    const host = renderMethods({
      ...METHOD_DATA, defaultMethod: "int",
      elements: [...METHOD_DATA.elements, { type: "price", visible: true }],
    }, false);
    const selected = () => findNode(host, (n) => n.className === "method on")?.children[1].textContent;
    const price = () => findNode(host, (n) => n.className === "price")?.children[0].textContent;
    expect(selected()).toBe("Международная карта");
    expect(price()).toContain("€");
    const russian = findNode(host, n => n.className === "method" && n.children[1]?.textContent === "Российская карта");
    russian?.children[0]?.listeners.change?.[0]?.();
    expect(selected()).toBe("Российская карта");
    expect(price()).toContain("₽");
  });

  it("does not render a payment-method selector for a Russian-only response", () => {
    const host = renderMethods({
      ...METHOD_DATA, methods: ["ru"], defaultMethod: "ru",
      elements: [...METHOD_DATA.elements, { type: "price", visible: true }],
    }, true);
    expect(methodLabels(host)).toEqual([]);
    expect(findNode(host, (n) => n.className === "price")?.children[0].textContent).toContain("₽");
  });

  it("lists the Russian card, the international card and PayPal when Apple Pay is unavailable", () => {
    const host = renderMethods(METHOD_DATA, false);
    expect(methodLabels(host)).toEqual(["Российская карта", "Международная карта", "PayPal"]);
  });

  it("puts Apple Pay after the international card and before PayPal", () => {
    const host = renderMethods(METHOD_DATA, true);
    expect(methodLabels(host)).toEqual(["Российская карта", "Международная карта", "Apple Pay", "PayPal"]);
  });

  it("hides Apple Pay for a subscription", () => {
    const host = renderMethods({ ...METHOD_DATA, kind: "subscription" }, true);
    expect(methodLabels(host)).toEqual(["Российская карта", "Международная карта", "PayPal"]);
  });

  it("renders the pay button with class pay before it is pressed", () => {
    const host = renderMethods(
      {
        ...METHOD_DATA,
        texts: { ...METHOD_DATA.texts, button: "Оплатить" },
        elements: [...METHOD_DATA.elements, { type: "button", visible: true }],
      },
      false,
    );
    expect(buttonClasses(host)).toEqual(["pay"]);
  });

  it("keeps only the international gateway when the widget is not in choice mode", () => {
    const host = renderMethods(
      { ...METHOD_DATA, paymentMode: "int", defaultMethod: "int" },
      false,
    );
    expect(methodLabels(host)).toEqual(["Международная карта", "PayPal"]);
  });
});

const VPN_HINT = "Страница оплаты не открывается. Если у вас включён VPN, выключите его и нажмите кнопку ещё раз.";

function walkNodes(host: MiniNode, visit: (node: MiniNode) => void) {
  const walk = (node: MiniNode | null) => {
    if (!node) return;
    visit(node);
    node.children.forEach(walk);
    walk(node.shadow);
  };
  walk(host);
}

function findNode(host: MiniNode, pred: (node: MiniNode) => boolean): MiniNode | null {
  let found: MiniNode | null = null;
  walkNodes(host, (node) => {
    if (!found && pred(node)) found = node;
  });
  return found;
}

function pressPay(host: MiniNode) {
  const email = findNode(host, (node) => node.attrs.type === "email");
  const button = findNode(host, (node) => node.tag === "button");
  if (!email || !button) throw new Error("pay form did not render");
  email.value = "sergei@zamkovoi.yoga";
  for (const fn of button.listeners.click ?? []) fn({ preventDefault() {} });
}

function renderCheckout(data: Record<string, unknown>) {
  vi.useFakeTimers();
  const document = {
    currentScript: null,
    readyState: "complete",
    addEventListener() {},
    querySelectorAll() {
      return [];
    },
    createElement: (tag: string) => miniNode(tag),
    createTextNode: (text: string) => {
      const node = miniNode("#text");
      node.textContent = String(text);
      return node;
    },
  };
  const window = {
    history: { state: null, replaceState() {} },
    location: { href: "https://site.ru/landing" },
    navigator: { language: "ru", languages: ["ru"] },
    document,
    addEventListener() {},
  };
  const context = createContext({
    window,
    document,
    navigator: window.navigator,
    history: window.history,
    URL,
    Intl,
    setTimeout,
    clearTimeout,
    fetch: () => new Promise(() => {}),
  });
  runInContext(source, context);
  const host = miniNode("div");
  (window as { HarmonizerWidget?: { render: (host: MiniNode, data: unknown, opts: unknown) => void } }).HarmonizerWidget?.render(
    host,
    data,
    { preview: false, apiBase: "https://api.test" },
  );
  return host;
}

const CHECKOUT_DATA = {
  ...METHOD_DATA,
  texts: {
    ...METHOD_DATA.texts,
    button: "Оплатить",
    errVpn: VPN_HINT,
  },
  elements: [
    { type: "method", visible: true },
    { type: "email", visible: true },
    { type: "button", visible: true },
  ],
};

describe("widget VPN stall hint", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the Russian pay button after 15s and shows errVpn", () => {
    const host = renderCheckout({ ...CHECKOUT_DATA, defaultMethod: "ru" });
    pressPay(host);
    expect(buttonClasses(host)).toEqual(["pay busy"]);
    expect(findNode(host, (node) => node.className === "err")?.textContent).toBe("");

    vi.advanceTimersByTime(15_000);

    expect(buttonClasses(host)).toEqual(["pay"]);
    expect(findNode(host, (node) => node.className === "err")?.textContent).toBe(VPN_HINT);
  });

  it("leaves the international pay button waiting after 15s", () => {
    const host = renderCheckout({ ...CHECKOUT_DATA, defaultMethod: "int" });
    pressPay(host);
    expect(buttonClasses(host)).toEqual(["pay busy"]);
    const error = findNode(host, (node) => node.className === "err");

    vi.advanceTimersByTime(15_000);

    expect(buttonClasses(host)).toEqual(["pay busy"]);
    expect(error?.textContent).toBe("");
    expect(error?.style.display).toBe("none");
  });
});
function miniScriptNode(attrs: Record<string, string>, src: string) {
  const inserted: MiniNode[] = [];
  const script = {
    attrs: { ...attrs },
    src,
    parentNode: {
      inserted,
      insertBefore(host: MiniNode) {
        inserted.push(host);
      },
    },
    getAttribute(name: string) {
      return script.attrs[name] ?? null;
    },
    setAttribute(name: string, value: string) {
      script.attrs[name] = value;
    },
  };
  return script;
}

type FetchCall = { url: string; init?: unknown };

/**
 * Boots widget.js with a real `mount()` over a mock <script> so tests can
 * drive the config-load path (data-api base → Supabase fallback → Vercel).
 */
function bootMountPage(opts: {
  href?: string;
  sessionStorage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  media?: { getUserMedia: () => Promise<unknown>; Recorder: unknown };
  crypto?: Pick<typeof webcrypto, "getRandomValues">;

  scriptAttrs: Record<string, string>;
  scriptSrc: string;
  fetchImpl: (url: string, init?: unknown) => Promise<unknown>;
}) {
  const document = {
    currentScript: null as unknown,
    readyState: "complete",
    addEventListener() {},
    querySelectorAll() {
      return [];
    },
    createElement: (tag: string) => miniNode(tag),
    createTextNode: (text: string) => {
      const node = miniNode("#text");
      node.textContent = String(text);
      return node;
    },
  };
  const events = new Map<string, Set<(ev: unknown) => void>>();
  const location = { href: opts.href || "https://site.ru/consult/" };
  const window = {
    crypto: opts.crypto || webcrypto,
    sessionStorage: opts.sessionStorage,
    MediaRecorder: opts.media?.Recorder,
    PointerEvent: class {},
    AudioContext: class {
      createAnalyser() { return { fftSize: 256, getByteTimeDomainData: (array: Uint8Array) => array.fill(180) }; }
      createMediaStreamSource() { return { connect() {} }; }
      async close() {}
      async resume() {}
    },
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!events.has(type)) events.set(type, new Set());
      events.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) { events.get(type)?.delete(fn); },
    history: { state: null, replaceState(_state: unknown, _title: string, href: string) { location.href = href; } },
    location,
    navigator: { language: "ru", languages: ["ru"], mediaDevices: opts.media },
    document,
  };
  const calls: FetchCall[] = [];
  const fetch = (url: string, init?: unknown) => {
    calls.push({ url, init });
    return opts.fetchImpl(url, init);
  };
  const script = miniScriptNode(opts.scriptAttrs, opts.scriptSrc);
  document.currentScript = script;
  const context = createContext({
    window,
    document,
    navigator: window.navigator,
    history: window.history,
    URL,
    Intl,
    performance, Blob, btoa, setInterval, clearInterval,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch,
  });
  runInContext(source, context);
  const host = script.parentNode.inserted[0] ?? null;
  return { window, calls, host, script, events };
}

async function flushMicrotasks(rounds = 8) {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
}

const WIDGET_CONFIG = {
  id: "w1",
  locale: "ru",
  available: true,
  methods: ["int"],
  defaultMethod: "int",
  paymentMode: "choice",
  kind: "one_time",
  prices: { int: { amount: 30, currency: "EUR" } },
  texts: { methodInt: "Международная карта", button: "Оплатить" },
  elements: [
    { type: "method", visible: true },
    { type: "email", visible: true },
    { type: "button", visible: true },
  ],
  style: {},
};

describe("widget config fallbacks", () => {
  it("starts the fallback after 1.5 s without waiting for the primary and cancels losers", async () => {
    vi.useFakeTimers();
    try {
      const page = bootMountPage({
        scriptAttrs: { "data-id": "w1", "data-lang": "ru", "data-api": "https://primary.test/hz" },
        scriptSrc: "https://site.ru/hz/widget.js",
        fetchImpl: (url) => url.startsWith("https://primary.test/")
          ? new Promise(() => {})
          : Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(WIDGET_CONFIG) }),
      });
      expect(page.calls).toHaveLength(1);
      vi.advanceTimersByTime(1499);
      expect(page.calls).toHaveLength(1);
      vi.advanceTimersByTime(1);
      await flushMicrotasks();
      expect(page.calls).toHaveLength(2);
      expect(findNode(page.host as MiniNode, (node) => node.tag === "button")).toBeTruthy();
      expect((page.calls[0].init as RequestInit).signal?.aborted).toBe(true);
      vi.advanceTimersByTime(10000);
      expect(page.calls).toHaveLength(2);
    } finally { vi.useRealTimers(); }
  });

  it("times out even when every origin returns headers but stalls reading JSON", async () => {
    vi.useFakeTimers();
    try {
      const page = bootMountPage({
        scriptAttrs: { "data-id": "w1", "data-lang": "ru", "data-api": "https://primary.test" },
        scriptSrc: "https://site.ru/hz/widget.js",
        fetchImpl: () => Promise.resolve({ ok: true, status: 200, json: () => new Promise(() => {}) }),
      });
      await flushMicrotasks();
      vi.advanceTimersByTime(11000);
      await flushMicrotasks();
      expect(page.calls).toHaveLength(3);
      expect(findNode(page.host as MiniNode, (node) => node.className === "hz-loadfail")).toBeTruthy();
      expect(page.calls.every(call => (call.init as RequestInit).signal?.aborted)).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("tries data-api first and falls back to the next base when it fails", async () => {
    const page = bootMountPage({
      scriptAttrs: { "data-id": "w1", "data-lang": "ru", "data-api": "https://primary.test/hz" },
      scriptSrc: "https://site.ru/hz/widget.js",
      fetchImpl: (url) => {
        if (url.startsWith("https://primary.test/")) return Promise.reject(new Error("down"));
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(WIDGET_CONFIG) });
      },
    });
    await flushMicrotasks();

    expect(page.calls.length).toBe(2);
    expect(page.calls[0].url).toContain("https://primary.test/hz/api/widget/w1");
    expect(page.calls[1].url).toContain("/functions/v1/hz-proxy/api/widget/w1");
    expect(page.script.getAttribute("data-hz-mounted")).toBe("1");
    expect(findNode(page.host as MiniNode, (node) => node.tag === "button")).toBeTruthy();
  });

  it("keeps the script origin as the primary base for legacy embeds without data-api", async () => {
    const page = bootMountPage({
      scriptAttrs: { "data-id": "w1", "data-lang": "ru" },
      scriptSrc: "https://api.old/widget.js",
      fetchImpl: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(WIDGET_CONFIG) }),
    });
    await flushMicrotasks();

    expect(page.calls.length).toBe(1);
    expect(page.calls[0].url).toContain("https://api.old/api/widget/w1");
  });

  it("shows a visible localized plate while every base is down and keeps retrying", async () => {
    vi.useFakeTimers();
    try {
      const page = bootMountPage({
        scriptAttrs: { "data-id": "w1", "data-lang": "ru", "data-api": "https://primary.test" },
        scriptSrc: "https://site.ru/hz/widget.js",
        fetchImpl: () => Promise.reject(new Error("all down")),
      });
      await flushMicrotasks();

      expect(page.calls.length).toBe(3);
      const plate = findNode(page.host as MiniNode, (node) => node.className === "hz-loadfail");
      expect(plate?.textContent).toContain("Форма оплаты временно не загрузилась");
      expect(plate?.textContent).toContain("sergei@zamkovoi.yoga");

      vi.advanceTimersByTime(20_000);
      await flushMicrotasks();

      expect(page.calls.length).toBe(6);
    } finally {
      vi.useRealTimers();
    }
  });
});

function renderWithBases(
  fetchImpl: (url: string, init?: unknown) => Promise<unknown>,
  apiBases?: string[],
  apiBase?: string,
  data: Record<string, unknown> = CHECKOUT_DATA,
) {
  const document = {
    currentScript: null,
    readyState: "complete",
    addEventListener() {},
    querySelectorAll() {
      return [];
    },
    createElement: (tag: string) => miniNode(tag),
    createTextNode: (text: string) => {
      const node = miniNode("#text");
      node.textContent = String(text);
      return node;
    },
  };
  const window = {
    crypto: webcrypto,
    history: { state: null, replaceState() {} },
    location: { href: "https://site.ru/landing" },
    navigator: { language: "ru", languages: ["ru"] },
    document,
    addEventListener() {},
  };
  const calls: FetchCall[] = [];
  const fetch = (url: string, init?: unknown) => {
    calls.push({ url, init });
    return fetchImpl(url, init);
  };
  const context = createContext({
    window,
    document,
    navigator: window.navigator,
    history: window.history,
    URL,
    Intl,
    setTimeout,
    clearTimeout,
    fetch,
  });
  runInContext(source, context);
  const host = miniNode("div");
  (window as unknown as { HarmonizerWidget?: { render: (host: MiniNode, data: unknown, opts: unknown) => void } })
    .HarmonizerWidget?.render(host, data, { preview: false, apiBases, apiBase });
  return { window, host, calls };
}

describe("free form in the landing script", () => {
  const data = {
    ...CHECKOUT_DATA, kind: "free", catalogId: "free-product", methods: [], defaultMethod: null,
    elements: CHECKOUT_DATA.elements.filter(e => e.type !== "method"),
    texts: { ...CHECKOUT_DATA.texts, notice: "Subscription", button: "Get", retryLabel: "Again", thanksTitle: "Done", thanksBody: "Thank you" },
  };
  it("ignores a cached subscription notice and preserves the optional custom footer", () => {
    const page = renderWithBases(vi.fn(), ["https://a.test"], undefined, {
      ...data,
      elements: [...data.elements, { type: "footer", visible: true }],
      texts: { ...data.texts, footer: "Custom footer" },
    });
    expect(findNode(page.host, n => n.textContent === "Subscription")).toBeNull();
    expect(findNode(page.host, n => n.textContent === "Custom footer")).toBeTruthy();
  });

  it("blocks double clicks, reuses the request on fallback and replaces the form inline", async () => {
    const page = renderWithBases(async url => {
      if (url.startsWith("https://a.test/")) throw new Error("offline");
      return { status: 200, json: async () => ({ received: true, successUrl: null }) };
    }, ["https://a.test", "https://b.test"], undefined, data);
    pressPay(page.host);
    pressPay(page.host);
    await flushMicrotasks(20);
    expect(page.calls).toHaveLength(2);
    const bodies = page.calls.map(c => JSON.parse((c.init as RequestInit).body as string));
    expect(bodies[0]).toMatchObject({ method: "free", catalogId: "free-product", checkoutAttemptId: expect.any(String) });
    expect(bodies[0]).toEqual(bodies[1]);
    expect(findNode(page.host, n => n.textContent === "Done")).toBeTruthy();
    expect(findNode(page.host, n => n.attrs.type === "email")).toBeNull();
    expect(page.window.location.href).toBe("https://site.ru/landing");
    const again = findNode(page.host, n => n.textContent === "Again")!;
    again.listeners.click[0]();
    expect(findNode(page.host, n => n.attrs.type === "email")?.value).toBe(bodies[0].email);
    pressPay(page.host);
    await flushMicrotasks(20);
    expect(JSON.parse((page.calls[2].init as RequestInit).body as string).checkoutAttemptId)
      .not.toBe(bodies[0].checkoutAttemptId);
  });

  it("goes straight to the configured site after success", async () => {
    const successUrl = "https://site.ru/course/";
    const page = renderWithBases(async () => ({
      status: 200, json: async () => ({ received: true, successUrl }),
    }), ["https://a.test"], undefined, data);
    pressPay(page.host);
    await flushMicrotasks(20);
    expect(page.window.location.href).toBe(successUrl);
  });
});

describe("widget checkout fallbacks", () => {
  it("moves invoice creation to the next base when the first drops the request", async () => {
    const page = renderWithBases(
      (url) => {
        if (url.startsWith("https://a.test/")) return Promise.reject(new Error("down"));
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ paymentUrl: "https://pay.example/form" }) });
      },
      ["https://a.test", "https://b.test"],
    );
    pressPay(page.host);
    await flushMicrotasks();

    expect(page.window.location.href).toBe("https://pay.example/form");
    expect(page.calls.length).toBe(2);
    expect(page.calls[0].url).toContain("https://a.test/api/widget/w1/checkout");
    expect(page.calls[1].url).toContain("https://b.test/api/widget/w1/checkout");
  });

  it("retries a 5xx checkout response on the next base", async () => {
    const page = renderWithBases(
      (url) => {
        if (url.startsWith("https://a.test/")) return Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({}) });
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ paymentUrl: "https://pay.example/ok" }) });
      },
      ["https://a.test", "https://b.test"],
    );
    pressPay(page.host);
    await flushMicrotasks();

    expect(page.window.location.href).toBe("https://pay.example/ok");
    expect(page.calls.length).toBe(2);
  });

  it("still posts to a lone apiBase when no list is given (legacy render calls)", async () => {
    const page = renderWithBases(
      () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ paymentUrl: "https://pay.example/legacy" }) }),
      undefined,
      "https://api.test",
    );
    pressPay(page.host);
    await flushMicrotasks();

    expect(page.window.location.href).toBe("https://pay.example/legacy");
    expect(page.calls.length).toBe(1);
    expect(page.calls[0].url).toContain("https://api.test/api/widget/w1/checkout");
  });
});

const credentials = { id: "72a28d23-f3f9-4ce8-af37-6c47bbee53f7", token: "a1b2c3" };
const fixtureUrl = "https://zamkovoi.yoga/landing";
const response = (data: unknown, status = 200) =>
  Promise.resolve({ ok: status < 300, status, json: async () => data });
type TestPage = ReturnType<typeof bootMountPage>;

function consultationPage(handler: (path: string, init: RequestInit) => Promise<unknown>, extras: {
  href?: string;
  sessionStorage?: Parameters<typeof bootMountPage>[0]["sessionStorage"];
  media?: Parameters<typeof bootMountPage>[0]["media"];
  crypto?: Parameters<typeof bootMountPage>[0]["crypto"];
  locale?: typeof WIDGET_LOCALES[number];
} = {}) {
  const locale = extras.locale || "ru";
  return bootMountPage({
    ...extras,
    href: extras.href || fixtureUrl,
    scriptAttrs: { "data-id": "w1", "data-lang": locale, "data-api": "https://api.test" },
    scriptSrc: "https://api.test/widget.js",
    fetchImpl: (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/api/widget/w1") return response({
        ...WIDGET_CONFIG, consultation: true, locale, texts: getWidgetEditableDefaults(locale),
        elements: [{ type: "name", visible: true }, { type: "price", visible: true }, ...WIDGET_CONFIG.elements],
      });
      return handler(path, init as RequestInit);
    },
  });
}

function node(page: TestPage, predicate: (node: MiniNode) => boolean) {
  const found = findNode(page.host!, predicate);
  if (!found) throw new Error("Missing UI element");
  return found;
}
function event(target: MiniNode, type: string, fields: Record<string, unknown> = {}) {
  for (const listener of target.listeners[type] || []) listener({ preventDefault() {}, ...fields });
}
function sendQuestion(page: TestPage) {
  event(node(page, n => n.className.startsWith("pay")), "click");
}
function edit(page: TestPage, value: string) {
  const input = node(page, n => n.tag === "textarea");
  input.value = value;
  event(input, "input");
}
function mediaFixture(contentType = "audio/webm;codecs=opus", hasTypeProbe = true, sample: BlobPart = "sound") {
  const stopTrack = vi.fn();
  const stream = { getTracks: () => [{ stop: stopTrack }] };
  let grant!: (stream: unknown) => void;
  const getUserMedia = vi.fn()
    .mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }))
    .mockResolvedValue(stream);
  class Recorder {
    static isTypeSupported = hasTypeProbe ? (type: string) => type === contentType : undefined;
    state = "inactive";
    mimeType = contentType;
    ondataavailable!: (event: { data: Blob }) => void;
    onstop!: () => void;
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      this.ondataavailable({ data: new Blob([sample]) });
      this.onstop();
    }
  }
  return { media: { getUserMedia, Recorder }, grant: () => grant(stream), stopTrack };
}
const pointer = { isPrimary: true, button: 0, pointerId: 1 };

describe("consultation landing and shared recorder", () => {
  afterEach(() => vi.useRealTimers());

  it.each(WIDGET_LOCALES)("renders the question without payment details before permission in %s", async locale => {
    const { media } = mediaFixture();
    const page = consultationPage(() => response({}), { locale, media });
    await flushMicrotasks();
    expect(findNode(page.host!, n => n.className === "price" || n.attrs.role === "radiogroup")).toBeNull();
    expect(findNode(page.host!, n => ["title", "text", "footer"].includes(n.className))).toBeNull();
    expect(node(page, n => n.attrs.role === "timer").textContent).toMatch(/15/);
    expect(node(page, n => n.tag === "textarea").attrs["aria-label"]).toBeTruthy();
    expect(node(page, n => n.tag === "textarea").attrs.maxlength).toBe(12000);
    expect(node(page, n => n.className === "mic").innerHTML).toContain("<svg");
    expect(node(page, n => n.className === "pay").textContent).toBe(getWidgetEditableDefaults(locale).questionContinue);
    expect(media.getUserMedia).not.toHaveBeenCalled();
    expect(findNode(page.host!, n => n.attrs.type === "email")).toBeNull();
  });

  it("uses a consultation response when the first server offers a stale payment-only configuration", async () => {
    const page = bootMountPage({
      scriptAttrs: {
        "data-id": "w1", "data-lang": "ru", "data-api": "https://stale.test", "data-flow": "consultation",
      },
      scriptSrc: "https://api.test/widget.js",
      fetchImpl: (url) => response({
        ...WIDGET_CONFIG,
        consultation: new URL(url).hostname !== "stale.test",
        texts: getWidgetEditableDefaults("ru"),
      }),
    });
    await flushMicrotasks(20);
    expect(page.calls).toHaveLength(2);
    expect(new URL(page.calls[0].url).hostname).toBe("stale.test");
    expect(new URL(page.calls[1].url).hostname).not.toBe("stale.test");
    expect(page.calls.every(c => new URL(c.url).searchParams.has("v"))).toBe(true);
    expect(node(page, n => n.tag === "textarea")).toBeTruthy();
    expect(findNode(page.host!, n => n.attrs.type === "email")).toBeNull();
  });

  it("uses the chosen preview step with independent titles, footers and price", () => {
    const data = {
      ...METHOD_DATA,
      consultation: true,
      texts: { ...getWidgetEditableDefaults("ru"), title: "Заголовок оплаты", questionPrompt: "Заголовок вопроса",
        questionFooter: "Текст под отправкой", footer: "Текст под оплатой" },
      elements: ["title", "method", "price", "email", "button", "footer"].map(type => ({ type, visible: true })),
      questionElements: [
        { type: "questionPrompt", visible: false },
        { type: "questionInput", visible: true },
        { type: "questionContinue", visible: true },
        { type: "questionFooter", visible: true },
      ],
    };
    const question = renderMethods(data, false, "question");
    expect(findNode(question, n => n.className === "title" || n.className === "price")).toBeNull();
    expect(findNode(question, n => n.tag === "textarea")).toBeTruthy();
    expect(findNode(question, n => n.textContent === "Текст под отправкой")).toBeTruthy();
    expect(findNode(question, n => n.textContent === "Текст под оплатой")).toBeNull();

    const payment = renderMethods(data, false, "payment");
    expect(findNode(payment, n => n.className === "title")?.textContent).toBe("Заголовок оплаты");
    expect(findNode(payment, n => n.className === "price")).toBeTruthy();
    expect(findNode(payment, n => n.textContent === "Текст под оплатой")).toBeTruthy();
    expect(findNode(payment, n => n.tag === "textarea")).toBeNull();
    expect(findNode(payment, n => n.textContent === "Текст под отправкой")).toBeNull();
  });

  it("shows the player in place of text and returns unsent text after deleting a recording", async () => {
    vi.useFakeTimers();
    const mic = mediaFixture();
    const drafts: Record<string, unknown>[] = [];
    const page = consultationPage((_path, init) => {
      drafts.push(JSON.parse(String(init.body)));
      return response(credentials);
    }, { media: mic.media });
    await flushMicrotasks();
    expect(node(page, n => n.attrs.role === "timer").textContent).toBe("до 15 мин.");
    edit(page, "Черновик вопроса");
    const button = node(page, n => n.className === "mic");
    event(button, "pointerdown", pointer);
    mic.grant();
    await flushMicrotasks();
    vi.advanceTimersByTime(600);
    event(button, "pointerup", pointer);
    expect(node(page, n => n.className.startsWith("question-input")).attrs["aria-hidden"]).toBe("true");
    expect(node(page, n => n.className.startsWith("question-review")).attrs["aria-hidden"]).toBe("false");
    expect(node(page, n => n.tag === "audio").src).toMatch(/^blob:/);
    const discard = node(page, n => n.className === "discard");
    expect(discard.textContent).toBe("Удалить запись");
    event(discard, "click");
    expect(node(page, n => n.attrs.role === "timer").textContent).toBe("до 15 мин.");
    expect(node(page, n => n.className.startsWith("question-input")).attrs["aria-hidden"]).toBe("false");
    expect(node(page, n => n.className.startsWith("question-review")).attrs["aria-hidden"]).toBe("true");
    expect(node(page, n => n.tag === "textarea").value).toBe("Черновик вопроса");
    sendQuestion(page);
    await flushMicrotasks(20);
    expect(drafts).toEqual([expect.objectContaining({ text: "Черновик вопроса" })]);
    expect(node(page, n => n.className === "price")).toBeTruthy();
  });

  it("reuses the UUID across lost responses and double taps, changes it for edited text, keeps question out of checkout", async () => {
    const drafts: Record<string, string>[] = [];
    let accepted = false;
    let checkout;
    const page = consultationPage((path, init) => {
      if (path.endsWith("/draft")) {
        drafts.push(JSON.parse(String(init.body)));
        return accepted ? response(credentials) : response({}, 429);
      }
      checkout = JSON.parse(String(init.body));
      return response({ paymentUrl: "https://pay.test" });
    }, { crypto: { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) } });
    await flushMicrotasks();
    edit(page, "question one");
    sendQuestion(page);
    sendQuestion(page);
    await flushMicrotasks();
    sendQuestion(page);
    await flushMicrotasks();
    accepted = true;
    edit(page, "question two");
    sendQuestion(page);
    await flushMicrotasks();
    expect(drafts).toHaveLength(3);
    expect(drafts[0]).toEqual(drafts[1]);
    const uuidV4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
    expect(drafts[0].requestId).toMatch(uuidV4);
    expect(drafts[2].requestId).not.toBe(drafts[1].requestId);
    pressPay(page.host!);
    await flushMicrotasks();
    expect(checkout).toMatchObject({ consultationId: credentials.id, consultationToken: credentials.token,
      checkoutAttemptId: expect.stringMatching(uuidV4) });
    expect(JSON.stringify(checkout)).not.toContain("question");
  });

  it("restores the same question after a full payment-provider redirect and clears it on success", async () => {
    const saved = new Map<string, string>();
    const sessionStorage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => { saved.set(key, value); },
      removeItem: (key: string) => { saved.delete(key); },
    };
    const registered = { ...credentials, token: "ab".repeat(32) };
    const handler = vi.fn((path: string, init: RequestInit) => {
      if (path.endsWith("/draft")) return response(registered);
      if (path.endsWith("/resume")) {
        expect(JSON.parse(String(init.body))).toEqual({ widgetId: "w1", ...registered });
        return response({ name: "Reader", email: "reader@example.org" });
      }
      return response({ paymentUrl: "https://payment.test/checkout" });
    });
    const first = consultationPage(handler, { sessionStorage });
    await flushMicrotasks(20);
    edit(first, "Sensitive question");
    sendQuestion(first);
    await flushMicrotasks(20);
    pressPay(first.host!);
    await flushMicrotasks(20);
    expect(first.window.location.href).toBe("https://payment.test/checkout");
    expect(saved.size).toBe(1);
    expect(JSON.stringify([...saved.values()])).not.toContain("Sensitive question");

    const fresh = consultationPage(handler, { sessionStorage });
    await flushMicrotasks(20);
    expect(node(fresh, n => n.tag === "textarea")).toBeTruthy();
    expect(findNode(fresh.host!, n => n.attrs.type === "email")).toBeNull();

    const pending = consultationPage(handler, { href: fixtureUrl + "?hz_unpaid=w1", sessionStorage });
    await flushMicrotasks(20);
    expect(node(pending, n => n.attrs.type === "email").value).toBe("reader@example.org");
    expect(handler.mock.calls.filter(([path]) => path.endsWith("/draft"))).toHaveLength(1);

    consultationPage(handler, { href: fixtureUrl + "?hz_paid=w1", sessionStorage });
    await flushMicrotasks(20);
    expect(saved.size).toBe(0);
  });

  it("strips the fragment, validates widget ownership and scrubs contact on a stale back/forward restore", async () => {
    let expired = false;
    const resume = vi.fn((_path: string, init: RequestInit) => {
      expect(JSON.parse(String(init.body))).toEqual({ widgetId: "w1", ...credentials });
      return expired ? response({}, 410) : response({ name: "Reader", email: "reader@example.org" });
    });
    const page = consultationPage(resume, { href: fixtureUrl + "#hz-consult=" + credentials.id + "." + credentials.token });
    await flushMicrotasks(20);
    expect(page.window.location.href).toBe(fixtureUrl);
    expect(node(page, n => n.attrs.type === "email").value).toBe("reader@example.org");
    expired = true;
    for (const name of ["pagehide", "pageshow"]) {
      for (const fn of Array.from(page.events.get(name) || [])) fn({ persisted: true });
    }
    await flushMicrotasks(20);
    expect(findNode(page.host!, n => n.attrs.type === "email")).toBeNull();
    expect(node(page, n => n.tag === "textarea").value).toBe("");
    expect(resume).toHaveBeenCalledTimes(2);
  });

  it.each([
    { mime: "audio/webm;codecs=opus", expectedType: "audio/webm", hasTypeProbe: true },
    { mime: "audio/mp4;codecs=mp4a.40.2", expectedType: "audio/mp4", hasTypeProbe: false },
  ])("records $expectedType after first permission and retries upload confirmation without a second PUT", async ({ mime, expectedType, hasTypeProbe }) => {
    vi.useFakeTimers();
    const mic = mediaFixture(mime, hasTypeProbe);
    let confirmed = false;
    const drafts: Record<string, unknown>[] = [];
    const puts: RequestInit[] = [];
    const page = consultationPage((path, init) => {
      if (path.endsWith("/draft")) {
        drafts.push(JSON.parse(String(init.body)));
        return response(confirmed ? { ...credentials, ready: true } : { ...credentials, uploadUrl: "https://storage.test/signed" });
      }
      if (path === "/signed") { puts.push(init); return response({}); }
      if (path.endsWith("/confirm")) return response({}, confirmed ? 200 : 409);
      throw new Error("unexpected request");
    }, { media: mic.media });
    await flushMicrotasks();
    edit(page, "Текст, который не отправится вместе с аудио");
    const button = node(page, n => n.className === "mic");
    const notice = node(page, n => n.className === "mic-notice");
    event(button, "pointerdown", pointer);
    expect(mic.media.getUserMedia).toHaveBeenCalledTimes(1);
    expect(notice.textContent).toBe("");
    vi.advanceTimersByTime(600);
    expect(notice.textContent).toBe("Разрешите доступ к микрофону");
    event(button, "pointerup", pointer);
    mic.grant();
    await flushMicrotasks();
    expect(notice.textContent).toBe("");
    expect(button.attrs["aria-label"]).toContain("Остановить");
    vi.advanceTimersByTime(1_200);
    expect(node(page, n => n.attrs.role === "timer").textContent).toBe("0:01");
    expect(button.style).toHaveProperty("boxShadow");
    event(button, "pointerdown", pointer);
    expect(button.attrs["aria-label"]).toContain("заново");
    expect(mic.stopTrack).toHaveBeenCalledTimes(1);
    sendQuestion(page);
    await flushMicrotasks(20);
    expect(findNode(page.host!, n => n.attrs.type === "email")).toBeNull();
    confirmed = true;
    sendQuestion(page);
    await flushMicrotasks(20);
    expect(node(page, n => n.attrs.type === "email")).toBeTruthy();
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({ method: "PUT", headers: { "Content-Type": expectedType } });
    expect(puts[0].body).toBeInstanceOf(Blob);
    expect(drafts[0]).toMatchObject({ contentType: expectedType, bytes: 5, duration: 1.2 });
    expect(drafts[0]).not.toHaveProperty("text");
    expect(drafts[0]).toEqual(drafts[1]);
    expect(page.calls.filter(c => c.url.endsWith("/confirm"))).toHaveLength(2);
  });

  it("resumes a large recording from the storage offset after the connection drops", async () => {
    vi.useFakeTimers();
    const length = 10_428_300;
    const chunk = 6 * 1024 * 1024;
    const mic = mediaFixture("audio/webm;codecs=opus", true, new Uint8Array(length));
    const endpoints: string[] = [];
    const offsets: number[] = [];
    const objectPath = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/question.webm";
    const uploadUrl = "https://project.supabase.co/storage/v1/object/upload/sign/consultation-audio/" + objectPath + "?token=upload-ticket";
    const session = "/storage/v1/upload/resumable/sign/session";
    let confirmed = false;
    const page = consultationPage(async (path, init) => {
      if (path.endsWith("/draft")) return response({ ...credentials, uploadUrl });
      if (path.endsWith("/confirm")) return response({}, confirmed ? 200 : 409);
      endpoints.push(String(init.method));
      const headers = init.headers as Record<string, string>;
      expect(headers["x-signature"]).toBe("upload-ticket");
      if (init.method === "POST") {
        expect(path).toBe("/storage/v1/upload/resumable/sign");
        expect(headers["Upload-Length"]).toBe(String(length));
        expect(headers["Upload-Metadata"]).toContain("objectName " + btoa(objectPath));
        return new Response(null, { status: 201, headers: { Location: session } });
      }
      expect(path).toBe(session);
      if (init.method === "HEAD") {
        return new Response(null, { status: 200, headers: { "Upload-Offset": String(chunk) } });
      }
      const offset = Number(headers["Upload-Offset"]);
      offsets.push(offset);
      expect((init.body as Blob).size).toBe(offset ? length - chunk : chunk);
      if (offsets.length === 2) throw new TypeError("disconnected");
      confirmed = offset === chunk;
      return new Response(null, { status: 204, headers: { "Upload-Offset": String(offset ? length : chunk) } });
    }, { media: mic.media });

    await flushMicrotasks(20);
    const button = node(page, n => n.className === "mic");
    event(button, "click", { detail: 0 });
    mic.grant();
    await flushMicrotasks(20);
    vi.advanceTimersByTime(900_000);
    const audio = node(page, n => n.tag === "audio");
    const src = audio.src;
    sendQuestion(page);
    await flushMicrotasks(60);
    expect(node(page, n => n.className === "question-status").textContent).toContain("Не удалось сохранить");
    expect(audio.src).toBe(src);
    expect(findNode(page.host!, n => n.attrs.type === "email")).toBeNull();

    sendQuestion(page);
    await flushMicrotasks(60);
    expect(endpoints).toEqual(["POST", "PATCH", "PATCH", "HEAD", "PATCH"]);
    expect(offsets).toEqual([0, chunk, chunk]);
    expect(node(page, n => n.attrs.type === "email")).toBeTruthy();
  });

  it("does not flash the permission hint on repeat even if the microphone takes time to start", async () => {
    vi.useFakeTimers();
    const mic = mediaFixture();
    const page = consultationPage(() => response({}), { media: mic.media });
    await flushMicrotasks();
    const button = node(page, n => n.className === "mic");
    const notice = node(page, n => n.className === "mic-notice");
    event(button, "click", { detail: 0 });
    mic.grant();
    await flushMicrotasks();
    vi.advanceTimersByTime(1_000);
    event(button, "click", { detail: 0 });
    event(node(page, n => n.className === "discard"), "click");

    let grantAgain!: (stream: unknown) => void;
    mic.media.getUserMedia.mockImplementationOnce(() => new Promise(resolve => { grantAgain = resolve; }));
    event(button, "click", { detail: 0 });
    vi.advanceTimersByTime(800);
    expect(notice.textContent).toBe("");
    grantAgain({ getTracks: () => [{ stop() {} }] });
    await flushMicrotasks();
    expect(button.attrs["aria-label"]).toContain("Остановить");
    vi.advanceTimersByTime(1_000);
    event(button, "click", { detail: 0 });
  });

  it("lets visitors send text after denying microphone access", async () => {
    vi.useFakeTimers();
    const mic = mediaFixture();
    mic.media.getUserMedia.mockReset().mockRejectedValue(Object.assign(new Error(), { name: "NotAllowedError" }));
    const handler = vi.fn(() => response(credentials));
    const page = consultationPage(handler, { media: mic.media });
    await flushMicrotasks();
    event(node(page, n => n.className === "mic"), "click", { detail: 0 });
    await flushMicrotasks();
    expect(node(page, n => n.className === "mic-notice").textContent).toContain("Проверьте доступ");
    edit(page, "Вопрос текстом");
    sendQuestion(page);
    await flushMicrotasks(20);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(node(page, n => n.attrs.type === "email")).toBeTruthy();
  });

  it.each([["user", 900], ["admin", 1800]] as const)("shows last-minute countdown, auto-stops and supports hold to re-record for %s", async (role, limit) => {
    vi.useFakeTimers();
    const mic = mediaFixture();
    const page = consultationPage(() => response({}), { media: mic.media, locale: "en" });
    await flushMicrotasks();
    const parent = miniNode("div");
    const onChange = vi.fn();
    const api = (page.window as unknown as { HarmonizerWidget: { createRecorder(host: MiniNode, opts: unknown): { destroy(): void } } }).HarmonizerWidget;
    const control = api.createRecorder(parent, { role, locale: "en", onChange });
    const button = findNode(parent, n => n.className === "mic")!;
    event(button, "click", { detail: 0 });
    mic.grant();
    await flushMicrotasks();
    const timer = findNode(parent, n => n.attrs.role === "timer")!;
    vi.advanceTimersByTime((limit - 59) * 1000 + 150);
    expect(timer.textContent).toBe("Remaining 0:59");
    expect(timer.className).toBe("timer ending");
    vi.advanceTimersByTime(58_850);
    expect(findNode(parent, n => n.tag === "audio")!.src).toMatch(/^blob:/);
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ duration: limit });
    expect(timer.className).toBe("timer");
    event(button, "pointerdown", pointer);
    await flushMicrotasks();
    vi.advanceTimersByTime(500);
    event(button, "pointerup", pointer);
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ duration: 0.5 });
    control.destroy();
    expect(mic.stopTrack).toHaveBeenCalledTimes(2);
  });
});
