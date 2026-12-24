import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { findLavaOffer } from "../account/lava";
import { defaultWidgetMethod, normalizeWidgetConfig } from "../../../lib/paymentWidget/config";
import { availableMethods, resolveWidgetOffer, thanksReturnUrl, unpaidReturnUrl, type LoadedWidget } from "./widgetServer";

vi.mock("../account/lava", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../account/lava")>();
  return { ...actual, findLavaOffer: vi.fn() };
});

const widget: LoadedWidget = {
  id: "widget", title: "Test", active: true,
  config: normalizeWidgetConfig({ paymentMode: "choice" }),
  catalog: {
    id: "product", tier: "talk_30", amount: 3000, currency: "RUB",
    title: "Test", description: null, product_kind: "one_time",
    lava_offer_id: "offer", product_ref: "", active: true,
  },
};
const lavaOffer = {
  id: "offer", name: "Offer",
  prices: [
    { currency: "EUR", amount: 30, periodicity: "ONE_TIME" },
    { currency: "USD", amount: 31, periodicity: "ONE_TIME" },
  ],
};

describe("widget payment gateway isolation", () => {
  beforeEach(() => {
    vi.stubEnv("PAYMENT_YOOKASSA_ENABLED", "true");
    vi.stubEnv("PAYMENT_LAVATOP_ENABLED", "true");
    vi.mocked(findLavaOffer).mockReset();
    vi.mocked(findLavaOffer).mockResolvedValue({
      product: { id: "product", title: "Test", offers: [lavaOffer] }, offer: lavaOffer,
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("offers only Russian cards to a confirmed RU visitor, without calling Lava", async () => {
    const offer = await resolveWidgetOffer(widget, "RU");
    expect(availableMethods(offer)).toEqual(["ru"]);
    expect(offer.ru).toEqual({ amount: 3000, currency: "RUB" });
    expect(findLavaOffer).not.toHaveBeenCalled();
  });

  it("offers both cards and defaults to international for a foreign IP even in Moscow's time zone", async () => {
    const offer = await resolveWidgetOffer(widget, "DE", { lavaTimeoutMs: 2000 });
    expect(availableMethods(offer)).toEqual(["ru", "int"]);
    expect(defaultWidgetMethod({ country: "DE", timeZone: "Europe/Moscow" })).toBe("int");
    expect(offer.int).toEqual({ offerId: "offer", amount: 30, currency: "EUR" });
    expect(findLavaOffer).toHaveBeenCalledWith("offer", { timeoutMs: 2000 });
  });

  it("uses USD for a US IP and does not hide international payments on unknown geo", async () => {
    expect((await resolveWidgetOffer(widget, "US")).int?.currency).toBe("USD");
    expect(availableMethods(await resolveWidgetOffer(widget, null))).toEqual(["ru", "int"]);
  });

  it("still supplies the Russian form when Lava is down for a foreign visitor", async () => {
    vi.mocked(findLavaOffer).mockRejectedValue(new Error("Lava timeout"));
    expect(availableMethods(await resolveWidgetOffer(widget, "DE", { lavaTimeoutMs: 2000 }))).toEqual(["ru"]);
  });

  it("still supplies the Russian form on a cold cache without waiting for Lava", async () => {
    vi.mocked(findLavaOffer).mockRejectedValue(new Error("Lava catalog is not current"));
    const started = Date.now();
    expect(availableMethods(await resolveWidgetOffer(widget, "DE"))).toEqual(["ru"]);
    expect(Date.now() - started).toBeLessThan(200);
  });

  it("never looks up Lava when a foreign visitor chooses Russian checkout", async () => {
    const offer = await resolveWidgetOffer(widget, null, { method: "ru" });
    expect(availableMethods(offer)).toEqual(["ru"]);
    expect(findLavaOffer).not.toHaveBeenCalled();
  });

  it("honors the configured payment mode and disabled gateways", async () => {
    const intOnly = { ...widget, config: normalizeWidgetConfig({ paymentMode: "int" }) };
    expect(availableMethods(await resolveWidgetOffer(intOnly, "DE"))).toEqual(["int"]);
    expect(availableMethods(await resolveWidgetOffer(intOnly, "RU"))).toEqual([]);
    expect(availableMethods(await resolveWidgetOffer(intOnly, null, { method: "ru" }))).toEqual([]);
    const ruOnly = { ...widget, config: normalizeWidgetConfig({ paymentMode: "ru" }) };
    expect(availableMethods(await resolveWidgetOffer(ruOnly, "DE", { method: "int" }))).toEqual([]);
    vi.stubEnv("PAYMENT_YOOKASSA_ENABLED", "false");
    expect(availableMethods(await resolveWidgetOffer(widget, "RU"))).toEqual([]);
  });
});

describe("thanksReturnUrl", () => {
  it("adds hz_paid and drops the hash", () => {
    expect(thanksReturnUrl("https://site.ru/landing?utm=1#form", "w1")).toBe("https://site.ru/landing?utm=1&hz_paid=w1");
  });

  it("rejects non-http pages", () => {
    expect(thanksReturnUrl("javascript:alert(1)", "w1")).toBeNull();
    expect(thanksReturnUrl(null, "w1")).toBeNull();
  });
});

describe("unpaidReturnUrl", () => {
  it("sets hz_unpaid, drops hz_paid and the hash", () => {
    expect(unpaidReturnUrl("https://site.ru/landing?utm=1&hz_paid=old#form", "w1")).toBe(
      "https://site.ru/landing?utm=1&hz_unpaid=w1",
    );
  });
});
