import { isWidgetLocale, type WidgetLocale } from "../../../lib/paymentWidget/copy";

export function answerLocale(buyer: unknown, accept = ""): WidgetLocale {
  if (isWidgetLocale(buyer)) return buyer;
  const languages = accept.split(",").map(entry => {
    const [tag, weight] = entry.trim().toLowerCase().split(";");
    return { base: tag.split("-")[0], q: weight ? Number(weight.trim().replace(/^q=/, "")) : 1 };
  }).filter(item => item.q > 0).sort((a, b) => b.q - a.q);
  for (const { base } of languages) if (isWidgetLocale(base)) return base;
  return "ru";
}

export const answerCopy: Record<WidgetLocale, {
  title: string; unavailable: string; until: string; play: string; pause: string;
  replay: string; seek: string; loading: string; error: string;
}> = {
  ru: { title: "Ответ на ваш вопрос", unavailable: "Ответ по этой ссылке недоступен.", until: "Доступен до",
    play: "Слушать", pause: "Пауза", replay: "С начала", seek: "Позиция воспроизведения", loading: "Загрузка записи…", error: "Не удалось открыть запись. Попробуйте ещё раз." },
  en: { title: "Your consultation answer", unavailable: "The answer is unavailable at this link.", until: "Available until",
    play: "Play", pause: "Pause", replay: "Replay", seek: "Playback position", loading: "Loading audio…", error: "Couldn’t open the recording. Please try again." },
  de: { title: "Die Antwort auf Ihre Frage", unavailable: "Unter diesem Link ist keine Antwort verfügbar.", until: "Verfügbar bis",
    play: "Abspielen", pause: "Pause", replay: "Von vorne", seek: "Wiedergabeposition", loading: "Aufnahme wird geladen…", error: "Die Aufnahme konnte nicht geöffnet werden. Bitte versuchen Sie es erneut." },
  fr: { title: "La réponse à votre question", unavailable: "La réponse est indisponible à cette adresse.", until: "Disponible jusqu’au",
    play: "Écouter", pause: "Pause", replay: "Réécouter", seek: "Position de lecture", loading: "Chargement de l’enregistrement…", error: "Impossible de lire l’enregistrement. Veuillez réessayer." },
  it: { title: "La risposta alla tua domanda", unavailable: "La risposta non è disponibile a questo link.", until: "Disponibile fino al",
    play: "Ascolta", pause: "Pausa", replay: "Riascolta", seek: "Posizione di riproduzione", loading: "Caricamento della registrazione…", error: "Impossibile aprire la registrazione. Riprova." },
  es: { title: "La respuesta a tu pregunta", unavailable: "La respuesta no está disponible en este enlace.", until: "Disponible hasta el",
    play: "Escuchar", pause: "Pausar", replay: "Volver al inicio", seek: "Posición de reproducción", loading: "Cargando la grabación…", error: "No se pudo abrir la grabación. Inténtalo de nuevo." },
  pt: { title: "A resposta à sua pergunta", unavailable: "A resposta não está disponível nesta ligação.", until: "Disponível até",
    play: "Ouvir", pause: "Pausar", replay: "Ouvir de novo", seek: "Posição de reprodução", loading: "A carregar a gravação…", error: "Não foi possível abrir a gravação. Tente novamente." },
  nl: { title: "Het antwoord op je vraag", unavailable: "Het antwoord is niet beschikbaar via deze link.", until: "Beschikbaar tot",
    play: "Afspelen", pause: "Pauzeren", replay: "Opnieuw afspelen", seek: "Afspeelpositie", loading: "Opname laden…", error: "De opname kan niet worden geopend. Probeer het opnieuw." },
};
