import type { SupabaseClient } from "@supabase/supabase-js";

import { emailsByUserId } from "./authEmails";

export type AdminLedgerRow = {
  id: string;
  kind: "grant" | "gateway";
  editable: boolean;
  user_id: string | null;
  amount: number;
  currency: string;
  tier: string;
  paid_until: string | null;
  source: string;
  provider: string;
  comment: string | null;
  created_at: string;
  edited_at: string | null;
  display_name?: string;
  email?: string;
  contract_id?: string | null;
  consultation_id?: string | null;
  /** Gateway contract status (active|cancelled|refunded|…). */
  status?: string | null;
  refundable?: boolean;
  /** `subscription` | `one_time` on gateway rows; null for manual grants. */
  product_kind?: string | null;
  /** e.g. `pass_30d` for tier without auto-renewal. */
  product_ref?: string | null;
};

type Options = {
  userId?: string;
  limit?: number;
  /** Skip this many rows in the merged (grants ∪ contracts) timeline. */
  offset?: number;
};

export type AdminPaymentLedgerPage = {
  payments: AdminLedgerRow[];
  total: number;
  limit: number;
  offset: number;
};

/**
 * Unified admin ledger: manual grants (editable) + gateway charges (Lava/YuKassa, read-only).
 * Amounts are gross in original payment currency.
 * Pagination merges both sources by `created_at` (fetch offset+limit from each, then slice).
 */
export async function loadAdminPaymentLedger(
  db: SupabaseClient,
  options: Options = {},
): Promise<AdminPaymentLedgerPage> {
  const limit = Math.min(options.limit ?? 200, 500);
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const fetchLimit = Math.min(offset + limit, 500);
  const userId = options.userId;

  let grantsQuery = db
    .from("payments")
    .select(
      "id, user_id, amount, currency, tier, paid_until, source, comment, created_at, edited_at, buyer_email, users(display_name)",
    )
    .order("created_at", { ascending: false })
    .limit(fetchLimit);
  if (userId) grantsQuery = grantsQuery.eq("user_id", userId);

  let contractsQuery = db
    .from("payment_contracts")
    .select(
      "id, contract_id, consultation_id, user_id, amount, currency, tier, status, provider, product_kind, product_ref, current_period_end, buyer_email, created_at, provider_payment_id, users(display_name)",
    )
    .in("status", ["active", "cancelled", "refunded"])
    .not("amount", "is", null)
    .order("created_at", { ascending: false })
    .limit(fetchLimit);
  if (userId) contractsQuery = contractsQuery.eq("user_id", userId);

  let grantsCountQuery = db.from("payments").select("id", { count: "exact", head: true });
  if (userId) grantsCountQuery = grantsCountQuery.eq("user_id", userId);

  let contractsCountQuery = db
    .from("payment_contracts")
    .select("id", { count: "exact", head: true })
    .in("status", ["active", "cancelled", "refunded"])
    .not("amount", "is", null);
  if (userId) contractsCountQuery = contractsCountQuery.eq("user_id", userId);

  const [grantsRes, contractsRes, grantsCountRes, contractsCountRes] = await Promise.all([
    grantsQuery,
    contractsQuery,
    grantsCountQuery,
    contractsCountQuery,
  ]);
  if (grantsRes.error) throw grantsRes.error;
  if (contractsRes.error) throw contractsRes.error;
  if (grantsCountRes.error) throw grantsCountRes.error;
  if (contractsCountRes.error) throw contractsCountRes.error;

  // Prefer buyer_email on the row — Auth Admin getUserById is slow and can 504.
  // Only resolve missing emails via Auth (typically rare).
  const needAuthEmail = [
    ...new Set(
      [...(grantsRes.data ?? []), ...(contractsRes.data ?? [])]
        .filter((r) => {
          const buyer = typeof r.buyer_email === "string" ? r.buyer_email.trim() : "";
          return !buyer && Boolean(r.user_id);
        })
        .map((r) => r.user_id as string),
    ),
  ];
  const emails =
    needAuthEmail.length > 0
      ? await emailsByUserId(db, needAuthEmail)
      : new Map<string, string>();

  const grantRows: AdminLedgerRow[] = (grantsRes.data ?? []).map((p) => {
    const user = p.users as { display_name?: string | null } | null;
    const buyer = typeof p.buyer_email === "string" ? p.buyer_email.trim() : "";
    const email =
      buyer ||
      (p.user_id ? emails.get(p.user_id as string) : null) ||
      "—";
    return {
      id: p.id as string,
      kind: "grant",
      editable: true,
      user_id: (p.user_id as string | null) ?? null,
      amount: Number(p.amount) || 0,
      currency: (p.currency as string) || "RUB",
      tier: p.tier as string,
      paid_until: (p.paid_until as string | null) ?? null,
      source: (p.source as string) || "manual",
      provider: "manual",
      comment: (p.comment as string | null) ?? null,
      created_at: p.created_at as string,
      edited_at: (p.edited_at as string | null) ?? null,
      display_name: ledgerDisplayName(user?.display_name, email === "—" ? null : email),
      email,
    };
  });

  const gatewayRows: AdminLedgerRow[] = (contractsRes.data ?? []).map((c) => {
    const user = c.users as { display_name?: string | null } | null;
    const provider = normalizeGatewayProvider(c.provider as string | null);
    const buyer = typeof c.buyer_email === "string" ? c.buyer_email.trim() : "";
    const email =
      buyer ||
      (c.user_id ? emails.get(c.user_id as string) : null) ||
      "—";
    const status = (c.status as string) || "active";
    return {
      id: `gw:${c.contract_id}`,
      kind: "gateway",
      editable: false,
      user_id: (c.user_id as string | null) ?? null,
      amount: Number(c.amount) || 0,
      currency: (c.currency as string) || "RUB",
      tier: c.tier as string,
      paid_until: (c.current_period_end as string | null) ?? null,
      source: provider,
      provider,
      comment: null,
      created_at: c.created_at as string,
      edited_at: null,
      display_name: ledgerDisplayName(user?.display_name, email === "—" ? null : email),
      email,
      contract_id: c.contract_id as string,
      consultation_id: c.consultation_id ?? null,
      status,
      refundable: status === "active" || status === "cancelled",
      product_kind: (c.product_kind as string | null) ?? null,
      product_ref: (c.product_ref as string | null) ?? null,
    };
  });

  const merged = [...grantRows, ...gatewayRows].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  const total = (grantsCountRes.count ?? 0) + (contractsCountRes.count ?? 0);
  return {
    payments: merged.slice(offset, offset + limit),
    total,
    limit,
    offset,
  };
}

export function normalizeGatewayProvider(raw: string | null | undefined): string {
  const p = (raw ?? "lavatop").toLowerCase();
  if (p === "yandex" || p === "yookassa" || p === "yukassa" || p === "yandex_kassa") return "yookassa";
  if (p === "lavatop" || p === "lava") return "lavatop";
  return p;
}

/** Имя для списка: display_name пользователя, иначе локальная часть email. */
export function ledgerDisplayName(
  displayName: string | null | undefined,
  email: string | null | undefined,
): string {
  const name = displayName?.trim();
  if (name) return name;
  const local = email?.split("@")[0]?.trim();
  if (local) return local;
  return "Без имени";
}
