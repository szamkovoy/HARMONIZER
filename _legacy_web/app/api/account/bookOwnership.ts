import type { SupabaseClient } from "@supabase/supabase-js";

/** Exact ILIKE pattern: `_` and `%` in an email must not act as wildcards. */
function ilikeExact(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Active book for this checkout email: the contact's Harmonizer account,
 * or any paid contract stored with the same buyer email (cabinet or widget).
 */
export async function emailHasActiveBook(
  db: SupabaseClient,
  email: string,
  userId: string | null,
): Promise<boolean> {
  if (userId && (await hasActiveBookPurchase(db, userId))) return true;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const { data, error } = await db
    .from("payment_contracts")
    .select("contract_id")
    .eq("product_kind", "one_time")
    .eq("tier", "book")
    .eq("status", "active")
    .ilike("buyer_email", ilikeExact(normalized))
    .limit(1);
  if (error) throw error;
  return !!data?.[0]?.contract_id;
}

/**
 * Active one-time book purchase (`payment_contracts`).
 * Shared by cabinet overview, purchases/book, and book/* routes.
 */
export async function hasActiveBookPurchase(
  db: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const { data, error } = await db
    .from("payment_contracts")
    .select("contract_id")
    .eq("user_id", userId)
    .eq("product_kind", "one_time")
    .eq("tier", "book")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  const row = data?.[0];
  return !!row?.contract_id;
}

export type ActiveBookPurchaseRow = {
  contractId: string;
  purchasedAt: string;
};

export async function getActiveBookPurchase(
  db: SupabaseClient,
  userId: string,
): Promise<ActiveBookPurchaseRow | null> {
  const { data, error } = await db
    .from("payment_contracts")
    .select("contract_id,created_at")
    .eq("user_id", userId)
    .eq("product_kind", "one_time")
    .eq("tier", "book")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  const row = data?.[0];
  if (!row?.contract_id) return null;
  return {
    contractId: row.contract_id,
    purchasedAt: row.created_at,
  };
}
