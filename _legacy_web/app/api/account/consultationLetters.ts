import { WIDGET_PUBLIC_ORIGIN } from "../../../lib/paymentWidget/config";
import type { WidgetLocale } from "../../../lib/paymentWidget/copy";
import { answerToken, resumeToken } from "../_utils/consultationTokens";
import { wrapMarketingEmailHtml } from "../_utils/emailTemplate";
import { consultationLanding } from "../widget/consultationLanding";
import { formatAlertMoscowTime } from "./paymentAlerts";

const copy: Record<WidgetLocale, [string, string, string, string]> = {
  ru: ["Завершите оплату консультации", "Я получил ваш вопрос. Оплата пока не подтверждена. По ссылке можно вернуться к оплате этого же вопроса.", "Ответ на ваш вопрос готов", "Послушайте ответ по ссылке ниже."],
  en: ["Complete your consultation payment", "Your question is saved. Follow the link to return to checkout.", "Your answer is ready", "Listen to your answer using the link below."],
  de: ["Bezahlung der Beratung abschließen", "Ihre Frage wurde gespeichert. Über den Link gelangen Sie zur Zahlung.", "Ihre Antwort ist bereit", "Über den folgenden Link können Sie Ihre Antwort anhören."],
  fr: ["Finalisez le paiement de votre consultation", "Votre question est enregistrée. Suivez le lien pour reprendre le paiement.", "Votre réponse est prête", "Écoutez votre réponse en suivant le lien ci-dessous."],
  it: ["Completa il pagamento della consulenza", "La tua domanda è stata salvata. Usa il link per tornare al pagamento.", "La tua risposta è pronta", "Ascolta la risposta seguendo il link qui sotto."],
  es: ["Completa el pago de tu consulta", "Tu pregunta está guardada. Sigue el enlace para volver al pago.", "Tu respuesta está lista", "Escucha la respuesta en el siguiente enlace."],
  pt: ["Conclua o pagamento da consulta", "A sua pergunta foi guardada. Siga a ligação para voltar ao pagamento.", "A sua resposta está pronta", "Ouça a resposta através da ligação abaixo."],
  nl: ["Rond de betaling van je consult af", "Je vraag is opgeslagen. Via de link kun je verdergaan met betalen.", "Je antwoord is klaar", "Beluister je antwoord via de onderstaande link."],
};

const details: Record<WidgetLocale, { greet: string; retention: string; pay: string; listen: string; regards: string }> = {
  ru: { greet: "Здравствуйте", retention: "Ответ будет доступен по ссылке в течение 30 дней.", pay: "Вернуться к оплате", listen: "Послушать ответ", regards: "С уважением,\nСергей Замковой" },
  en: { greet: "Hello", retention: "Your answer will be available through this link for 30 days.", pay: "Return to payment", listen: "Listen to the answer", regards: "Kind regards,\nSergei Zamkovoi" },
  de: { greet: "Hallo", retention: "Ihre Antwort ist über diesen Link 30 Tage lang verfügbar.", pay: "Zurück zur Zahlung", listen: "Antwort anhören", regards: "Mit freundlichen Grüßen\nSergei Zamkovoi" },
  fr: { greet: "Bonjour", retention: "Votre réponse sera disponible via ce lien pendant 30 jours.", pay: "Reprendre le paiement", listen: "Écouter la réponse", regards: "Bien cordialement,\nSergei Zamkovoi" },
  it: { greet: "Salve", retention: "La risposta sarà disponibile tramite questo link per 30 giorni.", pay: "Torna al pagamento", listen: "Ascolta la risposta", regards: "Cordiali saluti,\nSergei Zamkovoi" },
  es: { greet: "Hola", retention: "La respuesta estará disponible en este enlace durante 30 días.", pay: "Volver al pago", listen: "Escuchar la respuesta", regards: "Un cordial saludo,\nSergei Zamkovoi" },
  pt: { greet: "Olá", retention: "A sua resposta estará disponível nesta ligação durante 30 dias.", pay: "Voltar ao pagamento", listen: "Ouvir a resposta", regards: "Com os melhores cumprimentos,\nSergei Zamkovoi" },
  nl: { greet: "Hallo", retention: "Je antwoord blijft via deze link 30 dagen beschikbaar.", pay: "Terug naar betalen", listen: "Het antwoord beluisteren", regards: "Met vriendelijke groet,\nSergei Zamkovoi" },
};

const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function letter(locale: WidgetLocale, subject: string, body: string, link?: string, label?: string) {
  const bodyHtml = body.split(/\n\s*\n/).map(p => "<p>" + escape(p).replaceAll("\n", "<br>") + "</p>").join("");
  return {
    subject: subject.replace(/[\r\n]+/g, " ").trim(), locale,
    text: [body, link].filter(Boolean).join("\n\n"),
    html: wrapMarketingEmailHtml({ bodyHtml: bodyHtml + (link ? '<p><a href="' + escape(link) + '">' + escape(label ?? link) + "</a></p>" : ""), lang: locale, footer: null }),
  };
}

export function consultationLetter(kind: "reminder" | "answer", id: string, locale: WidgetLocale,
  options: { landing?: string; name?: string; reminderSubject?: string; reminderBody?: string } = {}) {
  const [subject, body, answerSubject, answerBody] = copy[locale];
  const { greet, retention, pay, listen, regards } = details[locale];
  const greeting = options.name?.trim() ? greet + ", " + options.name.trim() + "!" : greet + "!";
  if (kind === "answer") return letter(locale, answerSubject,
    [greeting, answerBody, retention, regards].join("\n\n"),
    WIDGET_PUBLIC_ORIGIN + "/consultations/answer/" + answerToken(id), listen);
  const landing = consultationLanding(options.landing);
  if (!landing) throw new Error("Missing trusted consultation landing");
  const fill = (s: string) => s.replaceAll("{{name}}", () => options.name || "");
  const reminder = options.reminderBody?.trim();
  return letter(locale, fill(options.reminderSubject?.trim() || subject),
    reminder ? fill(reminder) : [greeting, body, regards].join("\n\n"),
    landing + "#hz-consult=" + id + "." + resumeToken(id), pay);
}

export type WidgetReceipt = {
  at: string; amount: number; currency: string; product: string; name?: string; email?: string;
  duplicateOf?: string; contentMissing?: boolean;
};

export function widgetOwnerLetter(receipt: WidgetReceipt, contractId: string, consultationId: string | null) {
  const lines = [
    receipt.product, `${receipt.amount} ${receipt.currency}`,
    formatAlertMoscowTime(new Date(receipt.at)) + " (Москва)", receipt.name || "Имя не указано", receipt.email,
    "Договор " + contractId,
  ];
  if (receipt.duplicateOf) lines.push("Повторная оплата одного вопроса. Первый договор " + receipt.duplicateOf);
  if (receipt.contentMissing) lines.push("На момент подтверждения оплаты срок хранения истёк. Вопрос удалён.");
  return letter("ru", (receipt.duplicateOf ? "Повторная оплата · " : "Оплата · ") + receipt.product,
    lines.filter(Boolean).join("\n"), consultationId ? WIDGET_PUBLIC_ORIGIN + "/admin/consultations/" + consultationId : undefined);
}
