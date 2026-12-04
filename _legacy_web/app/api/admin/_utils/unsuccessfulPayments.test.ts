import { describe, expect, it } from "vitest";

import {
  laterPaymentCovers,
  RESOLVED_WITHIN_MS,
  type PaidFollowUp,
  type UnsuccessfulRow,
} from "./unsuccessfulPayments";

function problem(patch: Partial<UnsuccessfulRow> = {}): UnsuccessfulRow {
  return {
    contractId: "old",
    userId: "user-1",
    email: "a@b.c",
    tier: "master",
    productKind: "subscription",
    productRef: null,
    amount: 99,
    currency: "EUR",
    provider: "lavatop",
    reason: "renewal: Bank's malfunction",
    at: "2026-11-12T21:29:00.000Z",
    kind: "lapsed",
    ...patch,
  };
}

function paid(patch: Partial<PaidFollowUp> = {}): PaidFollowUp {
  return {
    contractId: "new",
    userId: "user-1",
    email: "a@b.c",
    tier: "master",
    productKind: "subscription",
    productRef: null,
    status: "active",
    failureReason: null,
    createdAt: "2026-11-12T21:45:00.000Z",
    ...patch,
  };
}

describe("later payment hides an unsuccessful row", () => {
  it("hides a failed renewal when the same person pays for the same product within 3 days", () => {
    expect(laterPaymentCovers(problem(), paid())).toBe(true);
  });

  it("keeps the row when the later payment is a different product", () => {
    expect(laterPaymentCovers(problem(), paid({ tier: "oracle", productKind: "subscription" }))).toBe(false);
  });

  it("hides a ruble webinar refusal after a euro payment for the same webinar pass", () => {
    const abandoned = problem({
      kind: "pending",
      tier: "webinar",
      productKind: "one_time",
      amount: 15,
      currency: "EUR",
      at: "2026-12-04T14:40:00.000Z",
    });
    const rub = paid({
      tier: "webinar",
      productKind: "one_time",
      createdAt: "2026-12-04T16:00:00.000Z",
    });
    expect(laterPaymentCovers(abandoned, rub)).toBe(true);
  });

  it("keeps the row when the same product is paid after 3 days", () => {
    const late = new Date(Date.parse("2026-11-12T21:29:00.000Z") + RESOLVED_WITHIN_MS + 60_000).toISOString();
    expect(laterPaymentCovers(problem(), paid({ createdAt: late }))).toBe(false);
  });

  it("does not treat another lapsed renewal as a successful payment", () => {
    expect(
      laterPaymentCovers(
        problem(),
        paid({ status: "cancelled", failureReason: "lapsed: no renewal" }),
      ),
    ).toBe(false);
  });

  it("matches the same email when the accounts differ", () => {
    expect(laterPaymentCovers(problem({ userId: null }), paid({ userId: "other" }))).toBe(true);
  });
});
