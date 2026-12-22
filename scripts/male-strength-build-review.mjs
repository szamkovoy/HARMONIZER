import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const data = JSON.parse(
  readFileSync(join(root, "content/courses/_male-strength-scrape.json"), "utf8"),
);

/** Фото в середине письма (не шапка). Порядок: N текстовых абзацев → фото → CTA → хвост. */
const MAIL_CONTENT_IMAGE = {
  5686246: "https://fs-thb01.getcourse.ru/fileservice/file/thumbnail/h/027ad09b0be828ea089960efd82db95c.jpg/s/600x/a/20752/sc/248",
  5686423: "https://fs-thb03.getcourse.ru/fileservice/file/thumbnail/h/a16d670ad2d8f2302dce625b371cac13.jpg/s/600x/a/20752/sc/218",
  5686459: "https://fs-thb02.getcourse.ru/fileservice/file/thumbnail/h/c27a9d0b7dc0bad4920300c1d88a763c.jpg/s/600x/a/20752/sc/223",
  5686488: "https://fs-thb02.getcourse.ru/fileservice/file/thumbnail/h/ff348aaf533a7dca141f7e1c0ca423a2.jpg/s/600x/a/20752/sc/314",
  5686544: "https://fs-thb02.getcourse.ru/fileservice/file/thumbnail/h/3b4b1cbd8292b8de9f187e5abdaec9e3.jpg/s/600x/a/20752/sc/439",
  5686562: "https://fs-thb01.getcourse.ru/fileservice/file/thumbnail/h/8f13e145935b7a32fd5b376807c614db.jpg/s/600x/a/20752/sc/101",
  5686578: "https://fs-thb02.getcourse.ru/fileservice/file/thumbnail/h/c6f6ae8ce7b407e017fa392808234ad9.jpg/s/600x/a/20752/sc/200",
  5686642: "https://fs-thb02.getcourse.ru/fileservice/file/thumbnail/h/86908089063cfe5a3df9719a952412d7.jpg/s/600x/a/20752/sc/23",
};
const TEXTS_BEFORE_MAIL_IMAGE = {
  5686246: 6,
  5686423: 2,
  5686459: 2,
  5686488: 2,
  5686544: 2,
  5686562: 2,
  5686578: 2,
  5686642: 3,
};

function ensureMailBlocks(mailing) {
  const paras = mailing.parts?.[0]?.paras;
  const split = TEXTS_BEFORE_MAIL_IMAGE[mailing.id];
  const img = MAIL_CONTENT_IMAGE[mailing.id];
  if (!paras?.length || split == null || !img) return;
  mailing.blocks = [
    ...paras.slice(0, split).map((text) => ({ type: "text", text })),
    { type: "image", src: img },
    ...paras.slice(split).map((text) => ({ type: "text", text })),
  ];
}

for (const m of data.mailings) ensureMailBlocks(m);

const CTAS = [
  "Нажмите кнопку ниже, чтобы открыть первый урок в браузере, или посмотрите его в Гармонизаторе на вкладке «День».",
  "Нажмите кнопку ниже, чтобы открыть второй урок в браузере, или посмотрите его в Гармонизаторе на вкладке «День».",
  "Кнопка ниже откроет третий урок в браузере; альтернативно посмотрите его в Гармонизаторе на вкладке «День».",
  "Чтобы перейти к четвёртому уроку в браузере, нажмите кнопку ниже, или откройте его в Гармонизаторе на вкладке «День».",
  "Нажмите кнопку ниже для просмотра пятого урока в браузере, или посмотрите его в Гармонизаторе на вкладке «День».",
  "Откройте шестой урок в браузере по кнопке ниже, или посмотрите его в Гармонизаторе на вкладке «День».",
  "Нажмите кнопку ниже, чтобы открыть седьмой урок в браузере, или посмотрите его в Гармонизаторе на вкладке «День».",
  "Нажмите кнопку ниже, чтобы открыть восьмой урок в браузере, или посмотрите его в Гармонизаторе на вкладке «День».",
];

const SOURCES = [
  {
    open: "10060554",
    lessonId: 218744861,
    mail: "10060555",
    mailingId: 5686246,
    delay: null,
    day: 0,
  },
  {
    open: "10060557",
    lessonId: 218744862,
    mail: "10060558",
    mailingId: 5686423,
    delay: "10060556",
    delayNote: "24 часа от текущего момента (подпись блока «2 урок»)",
    day: 1,
  },
  {
    open: "10060560",
    lessonId: 218744863,
    mail: "10060561",
    mailingId: 5686459,
    delay: "10060559",
    delayNote: "24 часа от текущего момента",
    day: 2,
  },
  {
    open: "10060562",
    lessonId: 218744865,
    mail: "10060563",
    mailingId: 5686488,
    delay: "10060578",
    delayNote: "24 часа от текущего момента (блок «4 урок» на графе после письма 3)",
    day: 3,
  },
  {
    open: "10060565",
    lessonId: 218744866,
    mail: "10060566",
    mailingId: 5686544,
    delay: "10060564",
    delayNote: "24 часа от текущего момента",
    day: 4,
  },
  {
    open: "10060568",
    lessonId: 218744867,
    mail: "10060569",
    mailingId: 5686562,
    delay: "10060567",
    delayNote: "24 часа от текущего момента",
    day: 5,
  },
  {
    open: "10060571",
    lessonId: 218744868,
    mail: "10060572",
    mailingId: 5686578,
    delay: "10060570",
    delayNote: "24 часа от текущего момента",
    day: 6,
  },
  {
    open: "10060581",
    lessonId: 218744869,
    mail: "10060582",
    mailingId: 5686642,
    delay: "10060580",
    delayNote: "1 день от текущего момента",
    day: 7,
  },
];

const DROP_EMAIL_LINES = [
  /^А в конце письма вы найдёте ссылку на первый урок/i,
  /^На этом введение закончено и я приглашаю вас перейти к первому уроку/i,
  /^Нажмите кнопку/i,
  /^Перейти к уроку/i,
];

function expandParas(paras) {
  const out = [];
  for (const p of paras) {
    if (p.includes("\n")) out.push(...p.split("\n").map((s) => s.trim()).filter(Boolean));
  else out.push(p);
  }
  return out;
}

function scrubInviteLines(p) {
  return p
    .replace(/\s*А в конце письма вы найдёте ссылку на первый урок курса\.?\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanMailPara(p) {
  const cleaned = scrubInviteLines(p);
  if (!cleaned || DROP_EMAIL_LINES.some((re) => re.test(cleaned))) return null;
  return cleaned;
}

function appendMailParas(lines, texts) {
  const paras = [];
  for (const t of texts) {
    for (const p of expandParas([t])) {
      const c = cleanMailPara(p);
      if (c) paras.push(c);
    }
  }
  for (let i = 0; i < paras.length; i++) {
    lines.push(paras[i]);
    const next = paras[i + 1];
    if (next === "Сергей Замковой") lines.push("");
    else if (i < paras.length - 1) lines.push("");
  }
}

/** Порядок: текст → фото (не шапка) → CTA → завершение → подпись */
function formatMailBody(mailing, idx) {
  const blocks = mailing.blocks || [];
  const beforeImg = [];
  const afterImg = [];
  let contentImage = null;

  const expectedImg = MAIL_CONTENT_IMAGE[mailing.id];
  for (const b of blocks) {
    if (b.type === "image") {
      if (expectedImg && b.src !== expectedImg) continue;
      contentImage = b.src;
      continue;
    }
    if (b.type === "text") {
      if (contentImage) afterImg.push(b.text);
      else beforeImg.push(b.text);
    }
  }

  const lines = [];
  appendMailParas(lines, beforeImg);

  if (contentImage) {
    if (lines.length) lines.push("");
    lines.push(" ");
    lines.push(`![фото в письме](${contentImage})`);
    lines.push(" ");
    lines.push("");
    lines.push(CTAS[idx]);
    if (afterImg.length) lines.push("");
    appendMailParas(lines, afterImg);
  } else {
    lines.push("");
    lines.push(CTAS[idx]);
  }

  return lines.join("\n");
}

function formatLessonBlocks(blocks, lessonIndex) {
  const out = [];
  for (const b of blocks) {
    if (b.type === "video") {
      if (out.length) out.push("");
      out.push(`**Видео:** https://player.vimeo.com/video/${b.vimeo}`);
      continue;
    }
    for (let i = 0; i < b.paras.length; i++) {
      let p = b.paras[i];
      if (/^ЗАДАНИ[ЯЕ]:?/i.test(p)) {
        if (out.length && out[out.length - 1] !== "") out.push("");
        out.push("**Задание**");
        out.push("");
        const rest = p.replace(/^ЗАДАНИ[ЯЕ]:?\s*/i, "").trim();
        if (rest) {
          p = rest;
        } else {
          continue;
        }
      }
      if (lessonIndex === 0 && /^1\. /i.test(p) && p.includes("  2. ")) {
        const chunks = p.split(/\s{2,}(?=\d+\. )/);
        for (let c = 0; c < chunks.length; c++) {
          out.push(chunks[c].trim());
          if (c < chunks.length - 1) out.push("");
        }
        continue;
      }
      if (lessonIndex === 2 && /^1\. /i.test(p) && /\.2\. /.test(p)) {
        const idx = p.search(/\.2\. /);
        if (idx > 0) {
          out.push(p.slice(0, idx + 1).trim());
          out.push("");
          out.push(p.slice(idx + 2).trim());
          continue;
        }
      }
      if (lessonIndex === 7 && /ЗДЕСЬ/.test(p)) {
        p = p.replace(
          /ЗДЕСЬ/i,
          "[ЗДЕСЬ](https://zamkovoi.ru/suria-namaskar/)",
        );
      }
      out.push(p);
      if (i < b.paras.length - 1) {
        const next = b.paras[i + 1];
        if (!/^ЗАДАНИ/i.test(next) && !/^\d+\./.test(next) && next.length > 80) out.push("");
      }
    }
  }
  return out.join("\n");
}

function lessonOpenLine(src, n) {
  if (n === 1) return "**Когда открывается:** сразу";
  if (n === 2)
    return "**Когда открывается:** через 1 день (пауза 24 ч в GetCourse; в Гармонизаторе — местная полночь со следующего календарного дня, с правилом покупки после 18:00)";
  if (src.delayNote?.includes("1 день"))
    return "**Когда открывается:** через 1 день";
  return "**Когда открывается:** через 1 день (пауза 24 ч в GetCourse; в Гармонизаторе — ещё одна полночь)";
}

const header = `# Мужская сила — программа для авторской проверки

**Код курса:** male-strength
**Название курса:** Мужская сила
**Тип:** practicum
**Доступ после последнего урока:** уточнить при проверке (в письмах срок не указан)
**Показ последнего урока:** 3 дня
**Вебинарный пропуск после последнего урока:** 5 дней
**Шапка писем:** content/courses/assets/male-strength/male-strength_email-header.png
**Размер шапки:** 530×154

Исходная воронка: [Мужская сила (по уроку в день), процесс 631098](https://sergei.zamkovoi.ru/pl/tasks/mission/process?id=631098). Сверка настроек пауз и страниц: 12 декабря 2026. Этап А; импорт и тест не запущены.

8 уроков и 8 писем, по письму на каждый урок. Отдельного завершающего письма без урока нет: после письма 8 в воронке идут группы и завершение процесса. Комментарии к уроку, социальный низ писем и группы не переносятся.

Первый урок и его письмо открываются сразу после покупки. Со второго урока — открытие в местную полночь (для урока 2 — со следующего календарного дня с учётом правила покупки после 18:00), письмо в 07:00 того же дня. В GetCourse паузы между уроками 2–7 — по 24 часа от текущего момента без ожидания фиксированного часа; перед уроком 8 — 1 день.

Кнопка во всех письмах GetCourse: «Перейти к уроку», цвет \`#D96459\`. Картинка в начале каждого письма GetCourse — та же шапка практикума; в текстах писем она не повторяется. В середине писем 1–8 — отдельная фотография (URL GetCourse в MD до выгрузки в Storage).

| № | Тип | Интервал после предыдущего | От покупки | Название | Письмо |
|---|---|---|---|---|---|
| 01 | Урок | Сразу | День 0 | Урок 1 | Да |
| 02 | Урок | 1 день | День 1 | Урок 2 | Да |
| 03 | Урок | 1 день | День 2 | Урок 3 | Да |
| 04 | Урок | 1 день | День 3 | Урок 4 | Да |
| 05 | Урок | 1 день | День 4 | Урок 5 | Да |
| 06 | Урок | 1 день | День 5 | Урок 6 | Да |
| 07 | Урок | 1 день | День 6 | Урок 7 | Да |
| 08 | Урок | 1 день | День 7 | Урок 8 | Да |

---

`;

const sections = [];
for (let i = 0; i < 8; i++) {
  const n = i + 1;
  const src = SOURCES[i];
  const mailing = data.mailings[i];
  const lesson = data.lessons[i];
  const num = String(n).padStart(2, "0");
  const titleShort = lesson.title.replace(/^Урок \d+:\s*/, "");

  sections.push(`## ${num}. ${titleShort}

${lessonOpenLine(src, n)}

### Письмо

**Тема:** ${mailing.subject}

${formatMailBody(mailing, i)}

### Урок

**Название страницы:** ${lesson.title}

${formatLessonBlocks(lesson.blocks, i)}

### Источники переноса

${src.delay ? `Пауза: блок ${src.delay}, ${src.delayNote}. ` : "Открытие сразу, без паузы на учебном пути. "}Открытие: блок ${src.open}, [урок ${src.lessonId}](https://sergei.zamkovoi.ru/pl/teach/control/lesson/view?id=${src.lessonId}). Письмо: блок ${src.mail}, [рассылка ${src.mailingId}](https://sergei.zamkovoi.ru/notifications/control/mailings/update/id/${src.mailingId}). Кнопка GetCourse: «${mailing.button.label}», \`${mailing.button.color}\`.

---
`);
}

const footer = `## Что исключено

Группы и служебные блоки не переносились: «Добавить в группу» (10060576, 10061461), «Удалить из группы» (10061457), «Завершение процесса» (10060575). Рекламная ветка: «Открыта акция» / «Закрыть акцию» / «Акция закончена» / урок-заглушка (10060579, 10060583, 10060584) — не на основном учебном пути. Ветка «Проверка открываемости уроков» (10060577) с условием «Не открыл 2 урока» и письмом «Письмо не открывает письма» (10060574).

## Вопросы и пометки для авторской правки

1. **Срок доступа к материалам после последнего урока** — в письмах не задан; нужно значение для поля «Доступ после последнего урока».
2. **Письмо 7** — блок перечисления практикумов/курсов оставлен как в GetCourse (ссылки уже на zamkovoi.yoga); проверьте актуальность списка и формулировок.
3. **Урок 8, задание 2** — в источнике просьба написать ратификацию в комментариях GetCourse; при внедрении в Гармонизаторе решить, оставляем текст как авторское задание без формы или адаптируем.
`;

writeFileSync(join(root, "content/courses/male-strength.review.md"), header + sections.join("\n") + footer);
console.log("Wrote content/courses/male-strength.review.md");