"use client";

import { useRef, useState } from "react";
import type { answerCopy } from "./copy";

type Props = {
  endpoint: string;
  expires: string;
  strings: (typeof answerCopy)["ru"];
};

export function AnswerPlayer({ endpoint, expires, strings }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const position = useRef(0);
  const restorePosition = useRef<number | null>(null);
  const requesting = useRef(false);
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "error" | "closed">("idle");

  async function load() {
    const player = audio.current;
    if (!player || requesting.current) return;
    if (Date.parse(expires) <= Date.now()) {
      player.removeAttribute("src");
      player.load();
      setPhase("closed");
      return;
    }
    requesting.current = true;
    setPhase("loading");
    try {
      const response = await fetch(endpoint, { cache: "no-store", referrerPolicy: "no-referrer" });
      if (response.status === 404) {
        setPhase("closed");
        return;
      }
      if (!response.ok) throw new Error("Audio ticket unavailable");
      const { url } = await response.json() as { url?: string };
      if (!url) throw new Error("Audio ticket missing");
      restorePosition.current = position.current;
      player.src = url;
      setPhase("ready");
      // Some mobile browsers require another tap after an asynchronous fetch.
      // In that case the native controls are already available.
      void player.play().catch(() => undefined);
    } catch {
      setPhase("error");
    } finally {
      requesting.current = false;
    }
  }

  return <div className="space-y-3">
    <audio
      ref={audio}
      hidden={phase !== "ready"}
      controls
      preload="none"
      className="w-full"
      aria-label={strings.title}
      onLoadedMetadata={event => {
        const target = restorePosition.current;
        restorePosition.current = null;
        if (target && Number.isFinite(event.currentTarget.duration)) {
          event.currentTarget.currentTime = Math.min(target, event.currentTarget.duration);
        }
      }}
      onTimeUpdate={event => {
        if (restorePosition.current === null) position.current = event.currentTarget.currentTime;
      }}
      onError={() => setPhase(current => current === "ready" ? "error" : current)}
    />
    {(phase === "idle" || phase === "error") && <button type="button" onClick={() => void load()}
      className="rounded-full bg-emerald-800 px-5 py-3 font-medium text-white hover:bg-emerald-900">
      {strings.play}
    </button>}
    {phase === "ready" && <button type="button" className="text-sm font-medium text-emerald-800 underline"
      onClick={() => {
        if (!audio.current) return;
        audio.current.currentTime = 0;
        void audio.current.play().catch(() => undefined);
      }}>{strings.replay}</button>}
    <p role="status" className="text-sm text-zinc-600">
      {phase === "loading" ? strings.loading : phase === "error" ? strings.error : phase === "closed" ? strings.unavailable : ""}
    </p>
  </div>;
}
