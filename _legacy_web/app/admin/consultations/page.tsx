"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdminListCard, ADMIN_LIST_STACK } from "../_components/AdminListCard";
import { adminFetch } from "../_lib/adminApi";
import { formatAdminDateTime } from "../_lib/adminDates";
import { useAdminInfiniteScroll } from "../_lib/useAdminInfiniteScroll";
import { statusLabel, type ConsultationSummary } from "./types";

type Page = { items: ConsultationSummary[]; nextCursor: string | null };

function ConsultationList({ needsResponse }: { needsResponse: boolean }) {
  const [rows, setRows] = useState<ConsultationSummary[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef<symbol | null>(null);
  const load = useCallback(async (cursor: string | null) => {
    if (request.current) return;
    const generation = Symbol();
    request.current = generation;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (needsResponse) params.set("needsResponse", "1");
      if (cursor) params.set("cursor", cursor);
      const data = await adminFetch<Page>("/api/admin/consultations?" + params);
      if (request.current !== generation) return;
      setRows(previous => cursor ? [...previous, ...data.items] : data.items);
      setNext(data.nextCursor);
    } catch (e) {
      if (request.current === generation) setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      if (request.current === generation) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [needsResponse]);

  useEffect(() => {
    void load(null);
    return () => { request.current = null; };
  }, [load]);
  const sentinel = useAdminInfiniteScroll(Boolean(next) && !loading && !error, () => void load(next));
  return (
    <div className={ADMIN_LIST_STACK}>
      {rows.map(row => <AdminListCard key={row.id} href={`/admin/consultations/${row.id}`}
        title={row.buyer_name || row.buyer_email || "Консультация"}
        subtitle={row.buyer_name ? row.buyer_email : null}
        meta={`${formatAdminDateTime(row.created_at)} · ${statusLabel[row.status]}`} />)}
      {!rows.length && !loading && !error && <p>{needsResponse ? "Все вопросы обработаны." : "Консультаций пока нет."}</p>}
      {loading && <p role="status">Загрузка…</p>}
      {error && <p role="alert">{error}</p>}
      {(next || error) && !loading && <button className="self-start underline" onClick={() => void load(next)}>
        {error ? "Повторить" : "Показать ещё"}
      </button>}
      <div ref={sentinel} />
    </div>
  );
}

export default function ConsultationsPage() {
  const [needsResponse, setNeedsResponse] = useState(false);
  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Консультации</h1>
      <label className="inline-flex items-center gap-2"><input type="checkbox" checked={needsResponse}
        onChange={event => setNeedsResponse(event.target.checked)} />Только требующие ответа</label>
      <ConsultationList key={String(needsResponse)} needsResponse={needsResponse} />
    </main>
  );
}
