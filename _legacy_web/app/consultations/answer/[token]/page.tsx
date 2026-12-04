import type { Metadata } from "next";
import { headers } from "next/headers";
import { lookupAnswer } from "../access";
import { answerCopy, answerLocale } from "../copy";
import { AnswerPlayer } from "../player";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function AnswerPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const header = await headers();
  let failed = false;
  const row = await lookupAnswer(token).catch(() => { failed = true; return null; });
  const locale = answerLocale(row?.locale, header.get("accept-language") ?? "");
  const strings = answerCopy[locale];
  const answer = row?.answer;
  return <main lang={locale} className="min-h-dvh bg-stone-50 px-5 py-16 text-zinc-900">
    <article className="mx-auto max-w-lg space-y-6 rounded-2xl bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-semibold">{strings.title}</h1>
      {answer ? <>
        <AnswerPlayer endpoint={`/consultations/answer/${token}/audio?revision=${answer.revision}`}
          expires={answer.expires} strings={strings} />
        <p className="text-sm text-zinc-600">{strings.until} <time dateTime={answer.expires}>
          {new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(new Date(answer.expires))} UTC
        </time></p>
      </> : <p>{failed ? strings.error : strings.unavailable}</p>}
    </article>
  </main>;
}
