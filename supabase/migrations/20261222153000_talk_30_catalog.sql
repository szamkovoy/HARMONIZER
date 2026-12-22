-- «30 минут общения»: разовая оплата с лендинга, как консультация.
-- ЮKassa 3000 ₽, оффер Lava 553e8e06-effc-4988-97eb-fa52fadcccb3 (30 € / 30 $).
-- Письмо и виджет скопированы с живой «Консультации»; в письме заменено название продукта.
-- Тариф приложения не меняется, пропуск на вебинары не выдаётся.

alter table public.payment_catalog drop constraint if exists payment_catalog_tier_check;
alter table public.payment_catalog
  add constraint payment_catalog_tier_check
  check (tier in (
    'oracle', 'master', 'webinar', 'webinar_pack', 'book',
    'spb_practicum', 'surcharge', 'yoga_course',
    'diagnostics', 'consultation', 'healing_session', 'talk_30'
  ));

alter table public.payment_contracts drop constraint if exists payment_contracts_tier_check;
alter table public.payment_contracts
  add constraint payment_contracts_tier_check
  check (tier in (
    'oracle', 'master', 'webinar', 'webinar_pack', 'book',
    'spb_practicum', 'surcharge', 'yoga_course',
    'diagnostics', 'consultation', 'healing_session', 'talk_30'
  ));

insert into public.payment_catalog
  (provider, tier, currency, amount, title, description, product_kind, lava_offer_id,
   webinar_credits, webinar_window_days, sort_order, letter_subject_i18n, letter_body_i18n)
values (
  'yookassa',
  'talk_30',
  'RUB',
  3000,
  '30 минут общения',
  '30 минут общения',
  'one_time',
  '553e8e06-effc-4988-97eb-fa52fadcccb3',
  null,
  null,
  95,
  jsonb_build_object(
    'ru', $sru$Согласование времени: 30 минут общения$sru$,
    'en', $sen$Scheduling 30 minutes of conversation$sen$,
    'de', $sde$Terminabstimmung: 30 Minuten Gespräch$sde$,
    'fr', $sfr$Accord sur l'horaire : 30 minutes d'échange$sfr$,
    'it', $sit$Accordo sull'orario: 30 minuti di conversazione$sit$,
    'es', $ses$Acordar la hora: 30 minutos de conversación$ses$,
    'pt', $spt$Acordo da hora: 30 minutos de conversa$spt$,
    'nl', $snl$Tijd afstemmen: 30 minuten gesprek$snl$
  ),
  jsonb_build_object(
    'ru', $bru$Здравствуйте, {{name}}!

Благодарю вас за запись на 30 минут общения. Укажите, пожалуйста, несколько вариантов (дата/время) которые вам удобны для нашей встречи. Чтобы мы друг друга однозначно поняли, укажите время в часовом поясе Москвы (GMT +3).

А также скажите - понадобится ли вам видеозапись нашей встречи? Я должен знать это заранее, чтобы в Zoom (где пройдет наша встреча), включить запись. В этом случае, после встречи, я пришлю вам ссылку на скачивание видеофайла этой записи. А через неделю я удалю этот файл из Zoom, чтобы он нигде не хранился, кроме как у вас. Я рекомендую вам воспользоваться этой возможностью, так как во время встречи мы можем затрагивать темы, которые чудесным образом будут быстро забываться (так работают защитные механизмы психики), а также обсуждать практики, которые в дальнейшем у вас может возникнуть необходимость пересмотреть.

С уважением,
Сергей Замковой$bru$,
    'en', $ben$Hello, {{name}}!

Thank you for signing up for 30 minutes of conversation. Please suggest several options (date/time) that suit you for our meeting. So that we understand each other without any ambiguity, please give the time in the Moscow time zone (GMT +3).

Please also tell me whether you will need a video recording of our meeting. I need to know this in advance so that I can turn recording on in Zoom (where our meeting will take place). In that case, after our conversation I will send you a link to download the video file of this recording. A week later I will delete this file from Zoom, so that it is not stored anywhere except with you. I recommend using this option, because in our conversation we may touch on topics that, strangely enough, are quickly forgotten (that is how the mind's defenses work), and we may also discuss practices that you may later need to revisit.

Kind regards,
Sergei Zamkovoi$ben$,
    'de', $bde$Guten Tag, {{name}}!

vielen Dank, dass Sie sich für 30 Minuten Gespräch angemeldet haben. Nennen Sie mir bitte mehrere Varianten (Datum/Uhrzeit), die Ihnen für unser Treffen passen. Damit wir einander eindeutig verstehen, geben Sie die Zeit bitte in der Zeitzone von Moskau an (GMT +3).

Sagen Sie mir bitte auch, ob Sie eine Videoaufzeichnung unseres Treffens benötigen. Das muss ich im Voraus wissen, damit ich in Zoom (wo unser Treffen stattfindet) die Aufzeichnung einschalten kann. In diesem Fall schicke ich Ihnen nach dem Gespräch einen Link zum Herunterladen der Videodatei dieser Aufzeichnung. Eine Woche später lösche ich diese Datei aus Zoom, damit sie nirgendwo gespeichert bleibt außer bei Ihnen. Ich empfehle, diese Möglichkeit zu nutzen, denn in dem Gespräch können wir Themen berühren, die auf merkwürdige Weise schnell vergessen werden (so arbeiten die Schutzmechanismen der Psyche), und auch Praktiken besprechen, die Sie später möglicherweise noch einmal ansehen möchten.

Mit freundlichen Grüßen
Sergei Zamkovoi$bde$,
    'fr', $bfr$Bonjour {{name}},

je vous remercie pour votre inscription à 30 minutes d'échange. Indiquez-moi, s'il vous plaît, plusieurs options (date/heure) qui vous conviennent pour notre rencontre. Pour que nous nous comprenions sans ambiguïté, indiquez l'heure dans le fuseau de Moscou (GMT +3).

Dites-moi aussi si vous aurez besoin d'un enregistrement vidéo de notre rencontre. Je dois le savoir à l'avance, afin d'activer l'enregistrement dans Zoom (où aura lieu notre rencontre). Dans ce cas, après notre échange, je vous enverrai un lien pour télécharger le fichier vidéo de cet enregistrement. Une semaine plus tard, je supprimerai ce fichier de Zoom, afin qu'il ne soit conservé nulle part ailleurs que chez vous. Je vous recommande d'utiliser cette possibilité, car lors de notre échange nous pouvons aborder des sujets qui, de façon étrange, s'oublient vite (c'est ainsi que fonctionnent les mécanismes de défense du psychisme), et aussi discuter de pratiques que vous pourriez avoir besoin de revoir plus tard.

Cordialement,
Sergei Zamkovoi$bfr$,
    'it', $bit$Buongiorno {{name}},

la ringrazio per l'iscrizione a 30 minuti di conversazione. Mi indichi, per favore, alcune opzioni (data/ora) che le sono comode per il nostro incontro. Perché ci capiamo senza ambiguità, indichi l'orario nel fuso di Mosca (GMT +3).

Mi dica anche se le servirà la registrazione video del nostro incontro. Devo saperlo in anticipo, per attivare la registrazione in Zoom (dove si svolgerà il nostro incontro). In questo caso, dopo l'incontro, le invierò un link per scaricare il file video di questa registrazione. Dopo una settimana cancellerò questo file da Zoom, così che non resti conservato da nessuna parte se non presso di lei. Le consiglio di usare questa possibilità, perché durante l'incontro possiamo toccare temi che, in modo sorprendente, si dimenticano in fretta (così funzionano i meccanismi di difesa della psiche), e anche discutere pratiche che in seguito potrebbe avere bisogno di rivedere.

Cordiali saluti,
Sergei Zamkovoi$bit$,
    'es', $bes$Hola, {{name}}:

gracias por apuntarte a 30 minutos de conversación. Indícame, por favor, varias opciones (fecha/hora) que te vengan bien para nuestro encuentro. Para que nos entendamos sin ambigüedad, indica la hora en la zona horaria de Moscú (GMT +3).

Dime también si necesitarás una grabación en vídeo de nuestro encuentro. Tengo que saberlo de antemano para activar la grabación en Zoom (donde tendrá lugar nuestro encuentro). En ese caso, después del encuentro, te enviaré un enlace para descargar el archivo de vídeo de esa grabación. Una semana después borraré ese archivo de Zoom, para que no quede guardado en ningún sitio salvo en tu poder. Te recomiendo usar esta posibilidad, porque en el encuentro podemos tocar temas que, de un modo extraño, se olvidan enseguida (así funcionan los mecanismos de defensa de la psique), y también comentar prácticas que más adelante puedas necesitar volver a ver.

Un saludo,
Sergei Zamkovoi$bes$,
    'pt', $bpt$Olá, {{name}}!

Obrigado por se inscrever em 30 minutos de conversa. Indique, por favor, algumas opções (data/hora) que lhe sejam convenientes para o nosso encontro. Para nos entendermos sem ambiguidade, indique a hora no fuso de Moscovo (GMT +3).

Diga-me também se vai precisar da gravação em vídeo do nosso encontro. Preciso de o saber antecipadamente, para ligar a gravação no Zoom (onde decorrerá o nosso encontro). Nesse caso, depois do encontro, envio-lhe uma ligação para descarregar o ficheiro de vídeo dessa gravação. Uma semana depois apago esse ficheiro do Zoom, para que não fique guardado em lado nenhum senão consigo. Recomendo que use esta possibilidade, porque no encontro podemos tocar em temas que, de um modo curioso, se esquecem depressa (é assim que funcionam os mecanismos de defesa da psique), e também falar de práticas que mais tarde possa precisar de rever.

Com os melhores cumprimentos,
Sergei Zamkovoi$bpt$,
    'nl', $bnl$Hallo {{name}},

dank je wel voor je aanmelding voor 30 minuten gesprek. Geef alsjeblieft een paar opties (datum/tijd) die jou schikken voor onze ontmoeting. Zodat we elkaar eenduidig begrijpen, geef de tijd in de tijdzone van Moskou (GMT +3).

Zeg ook of je een video-opname van onze ontmoeting nodig hebt. Dat moet ik van tevoren weten, zodat ik in Zoom (waar onze ontmoeting plaatsvindt) de opname kan aanzetten. In dat geval stuur ik je na het gesprek een link om het videobestand van deze opname te downloaden. Een week later verwijder ik dit bestand uit Zoom, zodat het nergens bewaard blijft behalve bij jou. Ik raad je aan hiervan gebruik te maken, omdat we in een gesprek thema's kunnen aanraken die op een wonderlijke manier snel vergeten worden (zo werken de afweermechanismen van de psyche), en ook praktijken bespreken die je later misschien opnieuw wilt bekijken.

Met vriendelijke groet,
Sergei Zamkovoi$bnl$
  )
)
on conflict (provider, tier, currency) do update
set amount = excluded.amount,
    title = excluded.title,
    description = excluded.description,
    product_kind = excluded.product_kind,
    lava_offer_id = excluded.lava_offer_id,
    webinar_credits = null,
    webinar_window_days = null,
    sort_order = excluded.sort_order,
    letter_subject_i18n = excluded.letter_subject_i18n,
    letter_body_i18n = excluded.letter_body_i18n,
    active = true,
    updated_at = now();

insert into public.payment_widgets (id, title, catalog_id, config, active)
select
  'c4a91e70-2b58-4d3f-8e16-7a0c9f2d5b41'::uuid,
  '30 минут общения',
  c.id,
  $cfg${
  "style": {
    "align": "center",
    "radius": 12,
    "fontSize": 14,
    "maxWidth": 480,
    "paddingX": 24,
    "textColor": "#1f2937",
    "titleSize": 24,
    "background": "transparent",
    "fontFamily": "Montserrat, Arial, sans-serif",
    "paddingTop": 24,
    "accentColor": "#f05b56",
    "borderColor": "#ffffff",
    "borderWidth": 0,
    "controlRadius": 6,
    "paddingBottom": 24,
    "buttonTextColor": "#ffffff"
  },
  "texts": {
    "de": {
      "thanksBody": "Die E-Mail ist bereits unterwegs. Antworten Sie bitte mit einigen passenden Terminen (Datum und Uhrzeit) nach Moskauer Zeit (GMT +3) und schreiben Sie, ob Sie eine Videoaufzeichnung des Treffens benötigen. Wenn sie innerhalb von 10 Minuten nicht ankommt, prüfen Sie den Spam-Ordner oder schreiben Sie an sergei@zamkovoi.yoga",
      "thanksTitle": "Vielen Dank für Ihre Zahlung!"
    },
    "en": {
      "thanksBody": "The email is already on its way. Please reply with a few dates and times that suit you, in Moscow time (GMT +3), and say whether you need a video recording of the meeting. If it does not arrive within 10 minutes, check your spam folder or write to sergei@zamkovoi.yoga",
      "thanksTitle": "Thank you for your payment!"
    },
    "es": {
      "thanksBody": "El correo ya va de camino. Respóndelo con varias fechas y horas que te vengan bien, en horario de Moscú (GMT +3), y di si necesitas la grabación en vídeo del encuentro. Si no llega en 10 minutos, revisa el spam o escribe a sergei@zamkovoi.yoga",
      "thanksTitle": "¡Gracias por tu pago!"
    },
    "fr": {
      "thanksBody": "L'e-mail est déjà en route. Répondez-y en indiquant plusieurs dates et heures qui vous conviennent, à l'heure de Moscou (GMT +3), et dites si vous avez besoin d'un enregistrement vidéo de la rencontre. S'il n'arrive pas dans les 10 minutes, vérifiez les courriers indésirables ou écrivez à sergei@zamkovoi.yoga",
      "thanksTitle": "Merci pour votre paiement !"
    },
    "it": {
      "thanksBody": "L'email è già in viaggio. Risponda indicando alcune date e orari comodi, nell'ora di Mosca (GMT +3), e dica se le serve la registrazione video dell'incontro. Se non arriva entro 10 minuti, controlli la cartella spam oppure scriva a sergei@zamkovoi.yoga",
      "thanksTitle": "Grazie per il pagamento!"
    },
    "nl": {
      "thanksBody": "De e-mail is al onderweg. Beantwoord hem met een paar data en tijden die jou schikken, in Moskou-tijd (GMT +3), en zeg of je een video-opname van de ontmoeting nodig hebt. Als hij er binnen 10 minuten niet is, kijk dan in de spam of schrijf naar sergei@zamkovoi.yoga",
      "thanksTitle": "Bedankt voor je betaling!"
    },
    "pt": {
      "thanksBody": "O e-mail já está a caminho. Responda com algumas datas e horas que lhe convenham, na hora de Moscovo (GMT +3), e diga se precisa da gravação em vídeo do encontro. Se não chegar em 10 minutos, verifique o spam ou escreva para sergei@zamkovoi.yoga",
      "thanksTitle": "Obrigado pelo seu pagamento!"
    },
    "ru": {
      "button": "ЗАПИСАТЬСЯ",
      "thanksBody": "Письмо уже отправлено на вашу почту. Ответьте на него: укажите несколько удобных вариантов даты и времени по Москве (GMT +3) и напишите, нужна ли видеозапись встречи. Если письма нет в течение 10 минут, проверьте папку «спам» или напишите на sergei@zamkovoi.yoga",
      "thanksTitle": "Спасибо за оплату!"
    }
  },
  "elements": [
    {
      "type": "title",
      "visible": false
    },
    {
      "type": "text",
      "visible": false
    },
    {
      "type": "method",
      "visible": true
    },
    {
      "type": "price",
      "visible": true
    },
    {
      "type": "name",
      "visible": true
    },
    {
      "type": "email",
      "visible": true
    },
    {
      "type": "button",
      "visible": true
    },
    {
      "type": "footer",
      "visible": true
    }
  ],
  "successUrl": null,
  "paymentMode": "choice",
  "requireName": true,
  "defaultLocale": "ru"
}$cfg$::jsonb,
  true
from public.payment_catalog c
where c.provider = 'yookassa' and c.tier = 'talk_30' and c.currency = 'RUB'
on conflict (id) do nothing;
