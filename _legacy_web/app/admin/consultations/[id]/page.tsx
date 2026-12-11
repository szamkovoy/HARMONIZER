"use client";

import Link from "next/link";
import Script from "next/script";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { WIDGET_SCRIPT_PATH } from "../../../../lib/paymentWidget/config";
import type { ConsultationRecording } from "../../../../lib/paymentWidget/recorder";
import { adminFetch, AdminApiError } from "../../_lib/adminApi";
import { getBrowserSupabase } from "../../_lib/supabaseBrowser";
import { formatAdminDateTime } from "../../_lib/adminDates";
import { statusLabel, type ConsultationDetail } from "../types";

type Ticket = { path: string; token: string; contentType: string };

function AnswerEditor({ row, onPublished }: { row: ConsultationDetail; onPublished: () => Promise<void> }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState<ConsultationRecording | null>(null);
  const uploaded = useRef<Ticket | null>(null);
  const publishing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!host.current || !ready) return;
    const create = window.HarmonizerWidget?.createRecorder;
    if (!create) { setError("Не удалось открыть диктофон."); return; }
    const recorder = create(host.current, { role: "admin", locale: "ru", onChange: value => {
      uploaded.current = null;
      setRecording(value);
      setError("");
    } });
    return () => recorder.destroy();
  }, [ready]);

  async function publish() {
    if (!recording || publishing.current) return;
    publishing.current = true;
    setBusy(true);
    setError("");
    const endpoint = `/api/admin/consultations/${row.id}/answer`;
    const post = <T,>(parameters: object) => adminFetch<T>(endpoint, {
      method: "POST", body: JSON.stringify({ ...parameters, revision: row.revision }),
    }, { timeoutMs: 65_000 });
    try {
      if (!uploaded.current) {
        const { bytes, contentType, blob, duration } = recording;
        const ticket = await post<Ticket>({ action: "upload", bytes, contentType, duration });
        const { error: uploadError } = await getBrowserSupabase().storage.from("consultation-audio")
          .uploadToSignedUrl(ticket.path, ticket.token, blob, { contentType: ticket.contentType, upsert: false });
        if (uploadError) throw new Error("Не удалось загрузить запись. Повторите попытку.");
        uploaded.current = ticket;
      }
      await post({ action: "publish", path: uploaded.current.path });
      await onPublished();
    } catch (e) {
      if (e instanceof AdminApiError && [409, 422].includes(e.status)) uploaded.current = null;
      setError(e instanceof Error ? e.message : "Не удалось опубликовать ответ.");
    } finally {
      publishing.current = false;
      setBusy(false);
    }
  }

  return <section className="space-y-3 rounded-2xl border border-zinc-200 p-4">
    <h2 className="font-semibold">{row.answerUrl ? "Записать новый ответ" : "Записать ответ"}</h2>
    <Script src={WIDGET_SCRIPT_PATH} onReady={() => setReady(true)} onError={() => setError("Не удалось открыть диктофон.")} />
    <div inert={busy} ref={host} />
    <button disabled={!recording || busy} onClick={() => void publish()}
      className="rounded-lg bg-emerald-800 px-4 py-2 text-white disabled:opacity-40">
      {busy ? "Публикация…" : row.answerUrl ? "Заменить опубликованный ответ" : "Опубликовать ответ"}
    </button>
    {error && <p role="alert">{error}</p>}
  </section>;
}

function formatPlaybackTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function QuestionPlayer({ id, url }: { id: string; url: string }) {
  const requested = useRef(false);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [playbackUnavailable, setPlaybackUnavailable] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [total, setTotal] = useState<number | null>(null);

  async function prepareSeekableAudio() {
    if (requested.current) return;
    requested.current = true;
    setPreparing(true);
    try {
      const result = await adminFetch<{ url: string }>(
        `/api/admin/consultations/${id}/question-playback`, { method: "POST" }, { timeoutMs: 65_000 },
      );
      setElapsed(0);
      setTotal(null);
      setPlaybackUrl(result.url);
    } catch {
      setPlaybackUnavailable(true);
    } finally {
      setPreparing(false);
    }
  }

  function updateTime({ currentTarget }: SyntheticEvent<HTMLAudioElement>) {
    setElapsed(currentTarget.currentTime);
    setTotal(Number.isFinite(currentTarget.duration) && currentTarget.duration > 0
      ? currentTarget.duration : null);
  }

  return <>
    <audio className="w-full" src={playbackUrl ?? url} controls={!preparing} preload="metadata"
      onTimeUpdate={updateTime}
      onDurationChange={updateTime}
      onLoadedMetadata={event => {
        updateTime(event);
        if (!playbackUrl && (!Number.isFinite(event.currentTarget.duration) || event.currentTarget.duration <= 0)) {
          event.currentTarget.pause();
          void prepareSeekableAudio();
        }
      }}
      onError={() => {
        if (playbackUrl) {
          setPlaybackUrl(null);
          setPlaybackUnavailable(true);
        } else {
          void prepareSeekableAudio();
        }
      }} />
    {preparing ? <p className="text-sm" role="status">Подготавливаем перемотку…</p> : total !== null ? (
      <p className="text-sm tabular-nums" aria-label="Прошло / длительность">
        {formatPlaybackTime(elapsed)} / {formatPlaybackTime(Math.round(total))}
      </p>
    ) : playbackUnavailable ? (
      <p className="text-sm">Длительность недоступна · {formatPlaybackTime(elapsed)}</p>
    ) : null}
  </>;
}

function Detail({ id }: { id: string }) {
  const [row, setRow] = useState<ConsultationDetail | null>(null);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setError("");
    try {
      const result = await adminFetch<ConsultationDetail>(`/api/admin/consultations/${id}`);
      if (current === generation.current) setRow(result);
    } catch (e) {
      if (current === generation.current) setError(e instanceof Error ? e.message : "Ошибка загрузки");
    }
  }, [id]);
  useEffect(() => {
    void load();
    return () => { generation.current += 1; };
  }, [load]);

  return <main className="mx-auto max-w-2xl space-y-5">
    <Link href="/admin/consultations" className="text-sm underline">К консультациям</Link>
    <h1 className="text-2xl font-semibold">{row?.buyer_name || "Консультация"}</h1>
    <button onClick={() => void load()} className="text-sm underline">Обновить карточку</button>
    {error && <p role="alert">{error}</p>}
    {!row && !error && <p role="status">Загрузка…</p>}
    {row && <>
      <div className="space-y-1 text-sm">
        <p>{statusLabel[row.status]} · {formatAdminDateTime(row.created_at)}</p>
        <p>{[row.buyer_email, row.buyer_locale].filter(Boolean).join(" · ")}</p>
        {row.paid_at && <p>Оплата · {formatAdminDateTime(row.paid_at)}</p>}
      </div>
      <section className="space-y-2"><h2 className="font-semibold">Вопрос</h2>
        {row.question_text && <p className="whitespace-pre-wrap break-words">{row.question_text}</p>}
        {row.questionUrl && <QuestionPlayer key={row.questionUrl} id={row.id} url={row.questionUrl} />}
        {!row.questionUrl && !row.question_text && <p>{row.status === "expired" ? "Содержимое удалено по сроку хранения." : "Вопрос пока недоступен."}</p>}
      </section>
      {row.answerUrl && <section className="space-y-2"><h2 className="font-semibold">Опубликованный ответ</h2>
        <audio className="w-full" src={row.answerUrl} controls preload="metadata" />
        <p className="text-sm">Доступен до {formatAdminDateTime(row.expires_at)}</p>
        {row.publicPath && <a className="underline" href={row.publicPath} target="_blank" rel="noreferrer">Открыть страницу покупателя</a>}
      </section>}
      {row.canPublish && <AnswerEditor key={row.revision} row={row} onPublished={load} />}
    </>}
  </main>;
}

export default function ConsultationPage() {
  const { id } = useParams<{ id: string }>();
  return <Detail key={id} id={id} />;
}
