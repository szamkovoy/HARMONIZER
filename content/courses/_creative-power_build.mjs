import { readFileSync, writeFileSync } from 'node:fs';

const emails = JSON.parse(readFileSync(new URL('./_creative-power_emails.json', import.meta.url), 'utf8'));
const lessons = JSON.parse(readFileSync(new URL('./_creative-power_lessons.json', import.meta.url), 'utf8'));
const steps = JSON.parse(readFileSync(new URL('./_creative-power-steps.json', import.meta.url), 'utf8'));
const lessonIds = JSON.parse(readFileSync(new URL('./_creative-power-ids.json', import.meta.url), 'utf8')).lessons;
const delays = JSON.parse(readFileSync(new URL('./_creative-power_delays.json', import.meta.url), 'utf8'));

const ORD = [
  'первый', 'второй', 'третий', 'четвёртый', 'пятый', 'шестой', 'седьмой', 'восьмой', 'девятый', 'десятый',
  'одиннадцатый', 'двенадцатый', 'тринадцатый', 'четырнадцатый', 'пятнадцатый', 'шестнадцатый', 'семнадцатый',
  'восемнадцатый', 'девятнадцатый', 'двадцатый', 'двадцать первый', 'двадцать второй', 'двадцать третий',
  'двадцать четвёртый', 'двадцать пятый', 'двадцать шестой', 'двадцать седьмой', 'двадцать восьмой',
  'двадцать девятый', 'тридцатый', 'тридцать первый', 'тридцать второй', 'тридцать третий', 'тридцать четвёртый',
  'тридцать пятый', 'тридцать шестой', 'тридцать седьмой', 'тридцать восьмой',
];

function delayDesc(delayId) {
  const d = delays[String(delayId)];
  if (!d) return `блок ${delayId}`;
  const view = d.htmlSnippet?.match(/view-elem\">([^<]+)/)?.[1]?.trim();
  let parts = {};
  try {
    parts = JSON.parse(d.delayVal)?.parts || {};
  } catch {
    parts = {};
  }
  const detail = view || `${parts.days || '0'} дн, ${parts.hours || '0'} ч, ${parts.minutes || '0'} мин`;
  return `блок ${delayId} «${d.title}»: ${detail}, от текущего момента (настройки GetCourse)`;
}

const META = steps.steps.map((s, i) => ({
  gap: i === 0 ? 0 : 1,
  delayId: s.delayBlock,
  delay: delayDesc(s.delayBlock),
  mailBlock: s.mailBlock,
  mailId: lessonIds.length === steps.steps.length ? emails[i]?.id : emails[i]?.id,
  openBlock: s.openBlock,
  lessonId: lessonIds[i],
  button: emails[i]?.button?.label || 'Перейти к уроку',
  buttonColor: emails[i]?.button?.color || '#6E9ECF',
  delayName: s.delayName,
}));

function dayWord(n) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return 'день';
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return 'дня';
  return 'дней';
}
function pad(n) {
  return String(n).padStart(2, '0');
}
function isName(s) {
  return s.trim() === 'Сергей Замковой';
}
function blankKind(p) {
  if (p.trim()) return null;
  if (/[ ]/.test(p) && !p.includes('\n')) return 'space';
  return 'empty';
}
function renderParas(paras) {
  const items = paras.map((p) => p.replace(/\u00a0/g, ' '));
  while (items.length && blankKind(items.at(-1))) items.pop();
  while (items.length && blankKind(items[0]) === 'empty') items.shift();
  let md = '';
  const ensureNl = () => {
    if (md && !md.endsWith('\n')) md += '\n';
  };
  for (let i = 0; i < items.length; i++) {
    const p = items[i];
    const kind = blankKind(p);
    if (kind === 'space') {
      ensureNl();
      md += ' \n';
      continue;
    }
    if (kind === 'empty') {
      ensureNl();
      md += '\n';
      continue;
    }
    let lead = 0;
    let trail = 0;
    const lm = p.match(/^\n+/);
    if (lm) lead = lm[0].length;
    if (!(items[i + 1] && isName(items[i + 1]))) {
      const tm = p.match(/\n+$/);
      if (tm) trail = tm[0].length;
    }
    const core = p.replace(/^\n+|\n+$/g, '');
    ensureNl();
    if (lead) md += '\n'.repeat(lead);
    md += core;
    if (trail) {
      md += '\n';
      md += '\n'.repeat(trail);
    }
  }
  return md.replace(/^\n+/, '').replace(/\s+$/, '');
}

function invitation(i) {
  const word = ORD[i];
  return `Нажмите кнопку ниже, чтобы открыть ${word} урок в браузере, или посмотрите его в Гармонизаторе на вкладке «День».`;
}

const PRESERVE_AUTHORED_EMAILS = 4;

function extractPreservedEmails(md, count) {
  const preserved = [];
  for (let n = 1; n <= count; n++) {
    const num = pad(n);
    const re = new RegExp(
      `^## ${num}\\.[^\\n]*\\n[\\s\\S]*?### Письмо\\n\\n\\*\\*Тема:\\*\\*[^\\n]+\\n\\n([\\s\\S]*?)\\n\\n(?:> \\*\\*Для вашей правки|### Урок)`,
      'm',
    );
    const m = md.match(re);
    preserved.push(m ? m[1].replace(/\s+$/, '') : null);
  }
  return preserved;
}

function splitClosingParas(paras) {
  const work = paras.map((p) => p.replace(/\u00a0/g, ' '));
  while (work.length && (blankKind(work.at(-1)) || isName(work.at(-1)))) work.pop();
  let closing = work.length ? work.pop() : null;
  if (closing && /^Желаю Вам плодотворного/i.test(closing.trim())) closing = null;
  let greeting = null;
  if (work.length && /^Здравствуйте/i.test(work[0].trim())) greeting = work.shift();
  const body = work.filter(
    (p) =>
      !/Нажмите кнопку,\s*чтобы его\s*посмотреть/i.test(p) &&
      !/Нажмите кнопку ниже/i.test(p) &&
      !/^Желаю Вам плодотворного/i.test(p.trim()),
  );
  return { greeting, body, closing };
}

function renderEmail(email, i) {
  const img = email.parts.find((p) => p.type === 'image');
  const textPart = email.parts.find((p) => p.type === 'text');
  if (!img) throw new Error(`Нет фото в письме ${i + 1}`);
  if (!textPart) throw new Error(`Нет текста в письме ${i + 1}`);

  if (i === 0) {
    const paras = textPart.paras;
    const techIdx = paras.findIndex((p) => /^\*\*Техника безопасности/i.test(p.trim()));
    if (techIdx > 0) {
      const { greeting, body, closing } = splitClosingParas(paras.slice(0, techIdx));
      const tail = renderParas(paras.slice(techIdx).filter((p) => !isName(p)));
      const chunks = [];
      if (greeting) {
        chunks.push(greeting.trim());
        chunks.push('');
      }
      const bodyText = renderParas(body);
      if (bodyText) chunks.push(bodyText);
      chunks.push(' ');
      chunks.push(`![фото письма](${img.src})`);
      chunks.push(' ');
      if (tail) chunks.push(tail);
      if (closing) {
        chunks.push('');
        chunks.push(closing.trim());
      }
      chunks.push('Сергей Замковой');
      chunks.push('');
      chunks.push(invitation(i));
      return chunks.join('\n');
    }
  }

  const { greeting, body, closing } = splitClosingParas(textPart.paras);
  const chunks = [];
  if (greeting) {
    chunks.push(greeting.trim());
    chunks.push('');
  }
  const bodyText = renderParas(body);
  if (bodyText) chunks.push(bodyText);
  chunks.push(' ');
  chunks.push(`![фото письма](${img.src})`);
  chunks.push(' ');
  chunks.push(invitation(i));
  chunks.push('');
  if (closing) chunks.push(closing.trim());
  chunks.push('Сергей Замковой');
  return chunks.join('\n').replace(/(вкладке «День»\.)\n(?!\n)/, '$1\n\n');
}

/** Границы уроков — фразы из задания Сергея (этап А). */
const LESSON_BOUNDS = [
  { start: 'в этом уроке мы рассмотрим', end: 'ваша цель на ближайшее время' },
  { start: 'Когда меня спрашивают', end: 'вокруг позвонков шейного отдела' },
  { start: 'ярче всего человеческое творчество', end: 'послушной вашему намерению' },
  { start: 'наша самоидентичность построена на прошлом опыте', throughVideos: 3 },
  { start: 'Сегодня мы продолжим', end: 'а также зевки' },
  { start: 'йогу можно понимать', end: 'важная ступень йоги' },
  { start: 'часто медитацию рассматривают', includeAudio: true },
  { start: 'предыдущие практические уроки', end: 'выполните этот комплекс полностью' },
  { start: 'во многих книгах', end: 'на внутренних состояниях' },
  { start: 'этот урок посвящен', end: 'как я рассказал в этом уроке' },
  { start: 'я надеюсь', end: 'руководствуйтесь своим состоянием' },
  { start: 'этот урок посвящен', end: 'связанных с профессиональной деятельностью' },
  { start: 'практически каждый наш шаг', end: 'преодолеть данный кризис' },
  { start: 'в течение месяца', end: 'по своему усмотрению' },
  { start: 'второй принцип первой ступени йоги', end: 'проведите день честности' },
  { start: 'всё живое развивается', end: 'вас движет этот поток' },
  { start: 'в конце прошлого урока', end: 'до следующего практического занятия' },
  { start: 'мы уже рассматривали', end: 'этого закона в вашей жизни' },
  { start: 'мы привыкли сравнивать', end: 'выполнять его' },
  { start: 'в этом уроке мы продолжим', end: 'до следующего практического урока курса' },
  { start: 'приглашаю вас', end: 'что будет происходить?' },
  { start: 'а ведь интересный вопрос', end: 'осознавайте и выполняйте' },
  { start: 'этот практический урок', end: 'рекомендую вам практиковать скороговорки' },
  { start: 'Курс называется', end: 'И выполняйте' },
  { start: 'Жизнь может быть', end: 'Закона в различных сферах' },
  { start: 'В течение месяца', end: 'Даниилом в течение недели' },
  { start: 'критика и самокритика', end: 'выполняйте, наблюдайте' },
  { start: 'помните', end: 'не пишите имейлы' },
  { start: 'В этом уроке', end: 'прогуживание по нотам' },
  { start: 'В Евангелии сказано', end: 'учитесь его выполнять' },
  { start: 'Между функциями', end: 'следите за его выполнением' },
  { start: 'Сегодня вас ожидает', end: 'к головному регистру и обратно' },
  { start: 'Уже были уроки', end: 'старайтесь выполнять' },
  { start: 'Этот урок посвящен', end: 'и выполняйте' },
  { start: 'Позади у нас', end: 'Пойте :)' },
  { start: 'Даже если вы далеки', end: 'силы на его выполнение' },
  { start: 'По дороге из Мурманска', end: 'которые выдавали сами себе :)' },
  { start: 'предлагаю вам', throughLastVideo: true },
];

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function trimThroughVideos(md, maxVideos) {
  const lines = md.split('\n');
  const out = [];
  let videoCount = 0;
  for (const line of lines) {
    if (videoCount >= maxVideos && line.startsWith('**')) break;
    if (videoCount >= maxVideos && line.trim() === '') continue;
    if (videoCount >= maxVideos) break;
    out.push(line);
    if (line.startsWith('**Видео:**')) videoCount += 1;
  }
  while (out.length && out.at(-1).trim() === '') out.pop();
  return out.join('\n').trim();
}

function trimLessonByBounds(md, i) {
  const spec = LESSON_BOUNDS[i];
  if (!spec) return md;
  if (spec.throughVideos) return trimThroughVideos(md, spec.throughVideos);
  if (spec.throughLastVideo) {
    const n = (md.match(/\*\*Видео:\*\*/g) || []).length;
    return trimThroughVideos(md, n || 1);
  }
  let t = md;
  if (spec.start) {
    const m = new RegExp(escapeRe(spec.start), 'i').exec(t);
    if (!m) return md;
    t = t.slice(m.index);
  }
  if (spec.end) {
    const re = new RegExp(escapeRe(spec.end), 'gi');
    let last = null;
    for (let m = re.exec(t); m; m = re.exec(t)) last = m;
    if (last) t = t.slice(0, last.index + last[0].length);
  }
  if (spec.includeAudio) {
    const audio = md.match(/\n\*\*Аудио:\*\*[^\n]+\n?/);
    if (audio && !t.includes('**Аудио:**')) t = `${t.trim()}\n\n${audio[0].trim()}`;
  }
  return t.trim();
}

const LESSON_POST = {
  25: (md) => md.split(/\+{5,}/)[0].replace(/\nКОПИЛКА[\s\S]*/i, '').trim(),
  35: (md) => md.replace(/\n+Просьба:\s*[\s\S]*/i, '').trim(),
};

function renderLesson(lesson) {
  const blocks = [];
  for (const block of lesson.blocks) {
    if (block.type === 'video') {
      if (blocks.length && blocks.at(-1) !== '') blocks.push('');
      blocks.push(`**Видео:** https://player.vimeo.com/video/${block.vimeo}`);
      blocks.push('');
      continue;
    }
    if (block.type === 'audio') {
      if (blocks.length && blocks.at(-1) !== '') blocks.push('');
      blocks.push(`**Аудио:** [скачать](${block.url})`);
      blocks.push('');
      continue;
    }
    const text = renderParas(block.paras || []);
    if (text) {
      if (blocks.length && blocks.at(-1) !== '' && !blocks.at(-1).startsWith('**Видео:**')) blocks.push('');
      blocks.push(text);
    }
  }
  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

let day = 0;
const rows = META.map((m, i) => {
  if (i) day += m.gap;
  const lesson = lessons.find((x) => x.id === m.lessonId);
  const title = lesson?.title || `Урок ${i + 1}`;
  const short = title.replace(/^Урок \d+: |^Эпилог$|^Комплекс /, '').slice(0, 52);
  return { i, day, title, short };
});

const videoCount = lessons.reduce((n, l) => n + l.blocks.filter((b) => b.type === 'video').length, 0);

let preservedEmails = [];
try {
  const prev = readFileSync(new URL('./creative-power.review.md', import.meta.url), 'utf8');
  preservedEmails = extractPreservedEmails(prev, PRESERVE_AUTHORED_EMAILS);
} catch {
  preservedEmails = [];
}

const lines = [];
lines.push('# Источник творческой силы — программа для авторской проверки');
lines.push('');
lines.push('**Код курса:** creative-power');
lines.push('**Название курса:** Источник творческой силы');
lines.push('**Тип:** course');
lines.push('**Лендинг:** https://zamkovoi.yoga/yoga5');
lines.push('**Доступ после последнего урока:** 90 дней (для авторской проверки: в воронке и письмах срок не найден)');
lines.push('**Показ последнего урока:** 3 дня');
lines.push('**Вебинарный пропуск после последнего урока:** 5 дней');
lines.push('**Шапка писем:** content/courses/assets/creative-power-email.png');
lines.push('**Размер шапки:** 600×254');
lines.push('');
lines.push('Исходная воронка: [Источник творческой силы (полностью), процесс 119568](https://sergei.zamkovoi.ru/pl/tasks/mission/process?id=119568). Сверка: 30 ноября 2026. Этап А, до авторской правки.');
lines.push('');
lines.push('38 учебных материалов и **38 писем** (по письму на каждый урок). Отдельного завершающего письма без урока нет: материалы 37 (эпилог) и 38 (комплекс йоги) — полноценные уроки. Группы в воронке на сроки не влияют и в программу не входят.');
lines.push('');
lines.push('Пауза перед первым уроком в GetCourse — **1 минута** (блок 1482349). Для Гармонизатора: урок и письмо **сразу** после покупки. Перед уроками 2–38 — **1 день** каждый (не multi-day сетка 3 урока в неделю из писем). Уроки открываются в местную полночь, письма — в 07:00. Правило 18:00 для второго урока — как в действующих курсах йоги. Дни выдачи при покупке до 18:00: D0–D37.');
lines.push('');
lines.push('В GetCourse интервалы между материалами в основном **2–3 дня** (см. «Источники переноса» по каждому материалу); в программу ниже заложена ежедневная выдача по вашему указанию. Воронка GetCourse описывает 3 урока в неделю ~12 недель; эту сетку в письмах не переписывал.');
lines.push('');
lines.push('В каждом письме GetCourse сверху была шапка 600×254. В тело письма она не копируется. Внутри письма — отдельная картинка; перед ней и после неё строка с одним пробелом (` \\n`). Кнопка во всех письмах — заливка **#6E9ECF**. После приветствия — пустая строка; порядок уроков 2+: основной текст → картинка → приглашение Гармонизатора → пустая строка → короткое пожелание → подпись. Подпись «Сергей Замковой» — на следующей строке после пожелания, без пустой строки перед именем. В авторском MD картинки пока с GetCourse; на этапе Б импортёр заливает их в Supabase Storage (`email-assets/…`) и подставляет прямой публичный URL (как make-dream/planet-love), не оставляя fileservice GetCourse в отправке.');
lines.push('');
lines.push('Фразы «в лучшем качестве это видео вы можете посмотреть в Ютубе» и ссылки под ними в уроки не входят.');
lines.push('');
lines.push('| № | Тип | Интервал после предыдущего | День | Название | Письмо |');
lines.push('|---|---|---|---|---|---|');
for (const row of rows) {
  const m = META[row.i];
  const kind = row.i === 36 ? 'Эпилог' : row.i === 37 ? 'Бонус-урок' : 'Урок';
  const gap = row.i === 0 ? 'Сразу' : `${m.gap} ${dayWord(m.gap)}`;
  lines.push(`| ${pad(row.i + 1)} | ${kind} | ${gap} | D${row.day} | ${row.short} | Да |`);
}
lines.push('');
lines.push('---');
lines.push('');

for (let i = 0; i < META.length; i++) {
  const m = META[i];
  const email = emails[i];
  const lesson = lessons.find((x) => x.id === m.lessonId);
  if (!email) throw new Error(`Нет письма ${i + 1}`);
  if (!lesson) throw new Error(`Нет урока ${m.lessonId}`);
  const title = lesson.title;
  const when = i === 0 ? 'сразу' : `через ${m.gap} ${dayWord(m.gap)}`;
  lines.push(`## ${pad(i + 1)}. ${title}`);
  lines.push('');
  lines.push(`**Когда открывается:** ${when}`);
  lines.push('');
  lines.push('### Письмо');
  lines.push('');
  lines.push(`**Тема:** ${email.subject}`);
  lines.push('');
  const emailBody =
    i < PRESERVE_AUTHORED_EMAILS && preservedEmails[i]
      ? preservedEmails[i]
      : renderEmail(email, i);
  lines.push(emailBody);
  lines.push('');
  if (i === 0) {
    lines.push('> **Для вашей правки:** В письме осталась сетка GetCourse «3 урока в неделю / 12 недель», «в то же время что это письмо» и 12 субботних вебинаров. В Гармонизаторе — ежедневная выдача с полуночи, письма в 07:00, правило 18:00 для второго урока. Исходное приглашение «Нажмите кнопку, чтобы его посмотреть» сохранено; добавлено приглашение Гармонизатора.');
    lines.push('');
  }
  lines.push('### Урок');
  lines.push('');
  lines.push(`**Название страницы:** ${title}`);
  lines.push('');
  let body = renderLesson(lesson);
  body = trimLessonByBounds(body, i);
  if (LESSON_POST[i]) body = LESSON_POST[i](body);
  if (!body) lines.push('> **Для вашей правки:** Текст урока на странице пуст или не прочитан автоматически — сверьте в GetCourse.');
  else lines.push(body);
  lines.push('');
  lines.push('### Источники переноса');
  lines.push('');
  lines.push(`- Письмо: [${email.id}](https://sergei.zamkovoi.ru/notifications/control/mailings/update/id/${email.id}) (блок ${m.mailBlock})`);
  lines.push(`- Урок: [${m.lessonId}](https://sergei.zamkovoi.ru/teach/control/lesson/view/id/${m.lessonId}) (выдача ${m.openBlock})`);
  lines.push(`- Пауза перед выдачей: ${m.delay}`);
  lines.push(`- Кнопка письма: «${m.button}», заливка ${m.buttonColor}.`);
  lines.push('');
  lines.push('---');
  lines.push('');
}

lines.push('## Что проверить');
lines.push('');
lines.push('- Срок доступа 90 дней в шапке — типичный для курсов йоги; в воронке явного срока нет, подтвердите.');
lines.push('- Границы уроков 1–38 в сборке обрезаны по старт/финиш-фразам из задания (урок 4 — по третьему видео, урок 7 — с MP3, урок 38 — по видео; урок 26 без «копилки», урок 36 без «Просьба»). При расхождении с GetCourse правьте `LESSON_BOUNDS` в `_creative-power_build.mjs`.');
lines.push('- Урок 7: в программе добавлена ссылка на MP3 медитации (`fs16.getcourse.ru/...ae1092.mp3`). Нужно решение по проигрыванию MP3 в приложении (аудио-блок или только ссылка).');
lines.push('- Урок 23: ссылка на RTF со скороговорками в тексте урока; сверьте порядок с GetCourse.');
lines.push('- Урок 35: в scrape не попали прямые ссылки на Word/фото текстов песен — при сверке с GetCourse может понадобиться догрузка.');
lines.push('- Урок 12: ссылка на litres.ru «Путь художника» сохранена в тексте.');
lines.push('- Письма 1–4: ручная правка Сергея в MD сохраняется при пересборке; письма 5–38 — машинная вёрстка по правилам выше.');
lines.push('- Картинки в письмах: в MD пока URL GetCourse; перед импортом — заливка в email CDN/Storage (см. `marketing_email/spec.md` § картинки письма).');
lines.push('- Последнее письмо (комплекс йоги): тема и кнопка из GetCourse — сверьте подпись кнопки.');
lines.push('');

writeFileSync(new URL('./creative-power.review.md', import.meta.url), lines.join('\n'));
console.log(JSON.stringify({ materials: META.length, emails: emails.length, lessons: lessons.length, videos: videoCount, out: 'content/courses/creative-power.review.md' }));