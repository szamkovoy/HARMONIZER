/**
 * Вкладка «Неуспешные»: один список отказов, брошенных счетов и неудачных продлений.
 * Статус abandoned не вводится — «брошенные» это pending старше часа.
 * Строка скрывается, если тот же человек в течение 3 суток оплатил тот же продукт.
 * Запись в payment_contracts при этом не удаляется.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const ABANDONED_AFTER_MS = 60 * 60 * 1000;
export const RESOLVED_WITHIN_MS = 3 * 24 * 60 * 60 * 1000;
const LIMIT = 100;
const PAGE = 1000;

const SELECT =
  "contract_id,user_id,buyer_email,tier,product_kind,product_ref,amount,currency,provider,failure_reason,created_at,updated_at,status";

const FOLLOW_SELECT =
  "contract_id,user_id,buyer_email,tier,product_kind,product_ref,status,failure_reason,created_at";

export type UnsuccessfulKind = "failed" | "lapsed" | "pending";

export type UnsuccessfulRow = {
  contractId: string;
  userId: string | null;
  email: string | null;
  tier: string;
  productKind: string | null;
  productRef: string | null;
  amount: number | null;
  currency: string | null;
  provider: string | null;
  reason: string | null;
  at: string;
  kind: UnsuccessfulKind;
};

export type PaidFollowUp = {
  contractId: string;
  userId: string | null;
  email: string | null;
  tier: string;
  productKind: string | null;
  productRef: string | null;
  status: string;
  failureReason: string | null;
  createdAt: string;
};

export function isLapsedFailureReason(reason: string | null | undefined): boolean {
  const value = (reason ?? "").trim().toLowerCase();
  return value.startsWith("renewal") || value.startsWith("lapsed");
}

export function classifyUnsuccessful(
  row: { status: string; failure_reason?: string | null; created_at: string },
  now: Date,
): UnsuccessfulKind | null {
  if (row.status === "failed") return "failed";
  if (row.status === "cancelled" && isLapsedFailureReason(row.failure_reason)) return "lapsed";
  if (row.status === "pending") {
    const created = new Date(row.created_at).getTime();
    if (Number.isFinite(created) && now.getTime() - created > ABANDONED_AFTER_MS) return "pending";
  }
  return null;
}

/** Оплата, которой закрывается более ранний отказ, брошенный счёт или срыв продления. */
export function isSuccessfulPayment(status: string, failureReason: string | null | undefined): boolean {
  if (status === "active" || status === "refunded") return true;
  return status === "cancelled" && !isLapsedFailureReason(failureReason);
}

export function samePayer(
  problem: { userId: string | null; email: string | null },
  payment: { userId: string | null; email: string | null },
): boolean {
  const left = problem.email?.trim().toLowerCase() || null;
  const right = payment.email?.trim().toLowerCase() || null;
  if (left && right && left === right) return true;
  return !!problem.userId && problem.userId === payment.userId;
}

export function sameProduct(
  problem: { tier: string; productKind: string | null; productRef: string | null },
  payment: { tier: string; productKind: string | null; productRef: string | null },
): boolean {
  return (
    problem.tier === payment.tier &&
    (problem.productKind ?? "") === (payment.productKind ?? "") &&
    (problem.productRef ?? "") === (payment.productRef ?? "")
  );
}

export function laterPaymentCovers(
  problem: UnsuccessfulRow,
  payment: PaidFollowUp,
  windowMs = RESOLVED_WITHIN_MS,
): boolean {
  if (payment.contractId === problem.contractId) return false;
  if (!samePayer(problem, payment)) return false;
  if (!sameProduct(problem, payment)) return false;
  if (!isSuccessfulPayment(payment.status, payment.failureReason)) return false;
  const problemAt = Date.parse(problem.at);
  const paidAt = Date.parse(payment.createdAt);
  if (!Number.isFinite(problemAt) || !Number.isFinite(paidAt)) return false;
  const delta = paidAt - problemAt;
  return delta > 0 && delta <= windowMs;
}

export function withoutResolved(
  rows: UnsuccessfulRow[],
  payments: PaidFollowUp[],
  windowMs = RESOLVED_WITHIN_MS,
): UnsuccessfulRow[] {
  return rows.filter((row) => !payments.some((payment) => laterPaymentCovers(row, payment, windowMs)));
}

type DbRow = {
  contract_id: string;
  user_id: string | null;
  buyer_email: string | null;
  tier: string;
  product_kind: string | null;
  product_ref: string | null;
  amount: number | null;
  currency: string | null;
  provider: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string | null;
};

type FollowRow = {
  contract_id: string;
  user_id: string | null;
  buyer_email: string | null;
  tier: string;
  product_kind: string | null;
  product_ref: string | null;
  status: string;
  failure_reason: string | null;
  created_at: string;
};

function mapRow(row: DbRow, at: string, kind: UnsuccessfulKind): UnsuccessfulRow {
  return {
    contractId: row.contract_id,
    userId: row.user_id,
    email: row.buyer_email,
    tier: row.tier,
    productKind: row.product_kind,
    productRef: row.product_ref,
    amount: row.amount,
    currency: row.currency,
    provider: row.provider,
    reason: row.failure_reason ?? (kind === "pending" ? "нет оплаты больше часа" : null),
    at,
    kind,
  };
}

function mapFollow(row: FollowRow): PaidFollowUp {
  return {
    contractId: row.contract_id,
    userId: row.user_id,
    email: row.buyer_email,
    tier: row.tier,
    productKind: row.product_kind,
    productRef: row.product_ref,
    status: row.status,
    failureReason: row.failure_reason,
    createdAt: row.created_at,
  };
}

async function take<T>(result: { data: unknown; error: { message: string } | null }): Promise<T[]> {
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? []) as T[];
}

async function fetchFollowPage(
  db: SupabaseClient,
  column: "user_id" | "buyer_email",
  values: string[],
): Promise<FollowRow[]> {
  const out: FollowRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("payment_contracts")
      .select(FOLLOW_SELECT)
      .in("status", ["active", "cancelled", "refunded"])
      .in(column, values)
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as FollowRow[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

async function loadPaidFollowUps(db: SupabaseClient, rows: UnsuccessfulRow[]): Promise<PaidFollowUp[]> {
  const userIds = [...new Set(rows.map((row) => row.userId).filter((id): id is string => !!id))];
  const emails = [...new Set(rows.map((row) => row.email?.trim().toLowerCase()).filter((email): email is string => !!email))];
  const chunks = <T,>(items: T[], size: number) => {
    const parts: T[][] = [];
    for (let i = 0; i < items.length; i += size) parts.push(items.slice(i, i + size));
    return parts;
  };
  const [byUser, byEmail] = await Promise.all([
    Promise.all(chunks(userIds, 80).map((part) => fetchFollowPage(db, "user_id", part))),
    Promise.all(chunks(emails, 80).map((part) => fetchFollowPage(db, "buyer_email", part))),
  ]);
  const seen = new Set<string>();
  const payments: PaidFollowUp[] = [];
  for (const row of [...byUser.flat(), ...byEmail.flat()]) {
    if (seen.has(row.contract_id)) continue;
    seen.add(row.contract_id);
    payments.push(mapFollow(row));
  }
  return payments;
}

export async function loadUnsuccessfulPayments(
  db: SupabaseClient,
  now = new Date(),
): Promise<{ rows: UnsuccessfulRow[] }> {
  const cutoff = new Date(now.getTime() - ABANDONED_AFTER_MS).toISOString();
  const [failed, renewal, lapsed, pending] = await Promise.all([
    take<DbRow>(
      await db.from("payment_contracts").select(SELECT).eq("status", "failed").order("updated_at", { ascending: false }).limit(LIMIT),
    ),
    take<DbRow>(
      await db
        .from("payment_contracts")
        .select(SELECT)
        .eq("status", "cancelled")
        .ilike("failure_reason", "renewal%")
        .order("updated_at", { ascending: false })
        .limit(LIMIT),
    ),
    take<DbRow>(
      await db
        .from("payment_contracts")
        .select(SELECT)
        .eq("status", "cancelled")
        .ilike("failure_reason", "lapsed%")
        .order("updated_at", { ascending: false })
        .limit(LIMIT),
    ),
    take<DbRow>(
      await db
        .from("payment_contracts")
        .select(SELECT)
        .eq("status", "pending")
        .lt("created_at", cutoff)
        .order("created_at", { ascending: false })
        .limit(LIMIT),
    ),
  ]);

  const seen = new Set<string>();
  const rows: UnsuccessfulRow[] = [];
  const push = (row: DbRow, at: string, kind: UnsuccessfulKind) => {
    if (seen.has(row.contract_id)) return;
    seen.add(row.contract_id);
    rows.push(mapRow(row, at, kind));
  };
  for (const row of failed) push(row, row.updated_at ?? row.created_at, "failed");
  for (const row of [...renewal, ...lapsed]) push(row, row.updated_at ?? row.created_at, "lapsed");
  for (const row of pending) push(row, row.created_at, "pending");

  const payments = rows.length ? await loadPaidFollowUps(db, rows) : [];
  return {
    rows: withoutResolved(rows, payments).sort((a, b) => b.at.localeCompare(a.at)),
  };
}
