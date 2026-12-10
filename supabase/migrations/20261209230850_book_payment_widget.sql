-- Landing widget for the existing book product (ЮKassa RUB + Lava offer on payment_catalog).
-- After payment, fulfill attaches the active book contract to the Harmonizer account
-- with the same email. The catalog letter is what the buyer receives; empty locales only.

insert into public.payment_widgets (id, title, catalog_id, config, active)
select
  'a7e3c1b4-6d20-4f8a-9c55-1b2e8d4f0a61'::uuid,
  'Книга',
  c.id,
  jsonb_build_object(
    'paymentMode', 'choice',
    'defaultLocale', 'ru',
    'texts', jsonb_build_object(
      'ru', jsonb_build_object(
        'title', 'Йога — путь волшебника',
        'text', 'После оплаты книга откроется в приложении «Гармонизатор», во вкладке «Профиль» — в аккаунте с этим email.',
        'thanksTitle', 'Спасибо за книгу!',
        'thanksBody', 'Письмо придёт на этот адрес. Установите «Гармонизатор» и войдите с этим же email: книга будет во вкладке «Профиль».'
      ),
      'en', jsonb_build_object(
        'title', 'Yoga - The Art Of Changes',
        'text', 'After payment the book opens in the Harmonizer app, on the Profile tab — in the account with this email.',
        'thanksTitle', 'Thank you for the book!',
        'thanksBody', 'A letter is on its way to this address. Install Harmonizer and sign in with this same email: the book will be on the Profile tab.'
      ),
      'de', jsonb_build_object(
        'title', 'Yoga: die Lebenskunst in der Veränderung',
        'text', 'Nach der Zahlung öffnet sich das Buch in der App Harmonizer, im Tab Profil — im Konto mit dieser E-Mail.',
        'thanksTitle', 'Danke für das Buch!',
        'thanksBody', 'Eine E-Mail kommt an diese Adresse. Installieren Sie Harmonizer und melden Sie sich mit derselben E-Mail an: das Buch liegt im Tab Profil.'
      ),
      'fr', jsonb_build_object(
        'title', 'Yoga : L’Art de la Métamorphose',
        'text', 'Après le paiement, le livre s’ouvre dans l’application Harmonizer, dans l’onglet Profil — sur le compte de cet e-mail.',
        'thanksTitle', 'Merci pour le livre !',
        'thanksBody', 'Un e-mail arrive à cette adresse. Installez Harmonizer et connectez-vous avec ce même e-mail : le livre sera dans l’onglet Profil.'
      ),
      'it', jsonb_build_object(
        'title', 'Yoga: L’Arte del Cambiamento',
        'text', 'Dopo il pagamento il libro si apre nell’app Harmonizer, nella scheda Profilo — nell’account di questa email.',
        'thanksTitle', 'Grazie per il libro!',
        'thanksBody', 'Una lettera arriva a questo indirizzo. Installa Harmonizer ed entra con la stessa email: il libro sarà nella scheda Profilo.'
      ),
      'es', jsonb_build_object(
        'title', 'Yoga: El Arte del Cambio',
        'text', 'Tras el pago, el libro se abre en la aplicación Harmonizer, en la pestaña Perfil — en la cuenta de este email.',
        'thanksTitle', '¡Gracias por el libro!',
        'thanksBody', 'Llegará una carta a esta dirección. Instala Harmonizer y entra con este mismo email: el libro estará en la pestaña Perfil.'
      ),
      'pt', jsonb_build_object(
        'title', 'Yoga: A Arte da Transformação',
        'text', 'Depois do pagamento, o livro abre na aplicação Harmonizer, no separador Perfil — na conta deste email.',
        'thanksTitle', 'Obrigado pelo livro!',
        'thanksBody', 'Uma carta chega a este endereço. Instale o Harmonizer e entre com este mesmo email: o livro estará no separador Perfil.'
      ),
      'nl', jsonb_build_object(
        'title', 'Yoga: De Kunst van Verandering',
        'text', 'Na betaling opent het boek in de app Harmonizer, op het tabblad Profiel — in het account van dit e-mailadres.',
        'thanksTitle', 'Dank je voor het boek!',
        'thanksBody', 'Er komt een brief naar dit adres. Installeer Harmonizer en log in met hetzelfde e-mailadres: het boek staat op het tabblad Profiel.'
      )
    )
  ),
  true
from public.payment_catalog c
where c.provider = 'yookassa' and c.currency = 'RUB' and c.tier = 'book'
on conflict (id) do nothing;

-- Fill only empty letter locales, so an already edited book letter stays as it is.
update public.payment_catalog c
set
  letter_subject_i18n = c.letter_subject_i18n || coalesce(subj.missing, '{}'::jsonb),
  letter_body_i18n = c.letter_body_i18n || coalesce(body.missing, '{}'::jsonb),
  updated_at = now()
from (
  select jsonb_object_agg(k, v) as missing
  from jsonb_each_text($subj${
    "ru": "Книга «Йога — путь волшебника» — ваша",
    "en": "The book “Yoga - The Art Of Changes” is yours",
    "de": "Das Buch „Yoga: die Lebenskunst in der Veränderung“ gehört Ihnen",
    "fr": "Le livre « Yoga : L’Art de la Métamorphose » est à vous",
    "it": "Il libro «Yoga: L’Arte del Cambiamento» è tuo",
    "es": "El libro «Yoga: El Arte del Cambio» es tuyo",
    "pt": "O livro «Yoga: A Arte da Transformação» é seu",
    "nl": "Het boek «Yoga: De Kunst van Verandering» is van jou"
  }$subj$::jsonb) as t(k, v)
  where coalesce(
    (select letter_subject_i18n->>k from public.payment_catalog
      where provider = 'yookassa' and currency = 'RUB' and tier = 'book'),
    ''
  ) = ''
) subj,
(
  select jsonb_object_agg(k, v) as missing
  from jsonb_each_text($body${
    "ru": "Здравствуйте, {{name}}!\n\nСпасибо за покупку книги «Йога — путь волшебника».\n\nКнига открывается в приложении «Гармонизатор», во вкладке «Профиль». Войдите в приложение с этим же email — с тем, на который пришло это письмо. Книга будет в этом аккаунте, и читать её можно с любого устройства, с того места, где вы остановились.\n\nДо встречи в книге!\nСергей Замковой",
    "en": "Hello, {{name}}!\n\nThank you for buying “Yoga - The Art Of Changes”.\n\nThe book opens in the Harmonizer app, on the Profile tab. Sign in with this same email — the one this letter came to. The book will be in that account, and you can read it on any device, continuing from where you left off.\n\nSee you in the book!\nSergei Zamkovoi",
    "de": "Guten Tag, {{name}}!\n\nDanke für den Kauf von „Yoga: die Lebenskunst in der Veränderung“.\n\nDas Buch öffnet sich in der App Harmonizer, im Tab Profil. Melden Sie sich mit derselben E-Mail an — der, an die dieser Brief gekommen ist. Das Buch liegt dann in diesem Konto, und Sie können es auf jedem Gerät weiterlesen, dort, wo Sie aufgehört haben.\n\nBis bald im Buch!\nSergei Zamkovoi",
    "fr": "Bonjour, {{name}} !\n\nMerci d’avoir acheté « Yoga : L’Art de la Métamorphose ».\n\nLe livre s’ouvre dans l’application Harmonizer, dans l’onglet Profil. Connectez-vous avec ce même e-mail — celui qui a reçu cette lettre. Le livre sera dans ce compte, et vous pourrez le lire sur n’importe quel appareil, là où vous vous êtes arrêté.\n\nÀ bientôt dans le livre !\nSergei Zamkovoi",
    "it": "Buongiorno, {{name}}!\n\nGrazie per aver acquistato «Yoga: L’Arte del Cambiamento».\n\nIl libro si apre nell’app Harmonizer, nella scheda Profilo. Entra con la stessa email — quella a cui è arrivata questa lettera. Il libro sarà in quell’account, e potrai leggerlo su qualsiasi dispositivo, dal punto in cui ti sei fermato.\n\nA presto nel libro!\nSergei Zamkovoi",
    "es": "Hola, {{name}}!\n\nGracias por comprar «Yoga: El Arte del Cambio».\n\nEl libro se abre en la aplicación Harmonizer, en la pestaña Perfil. Entra con este mismo email — el que ha recibido esta carta. El libro estará en esa cuenta, y podrás leerlo en cualquier dispositivo, desde donde lo dejaste.\n\n¡Hasta pronto en el libro!\nSergei Zamkovoi",
    "pt": "Olá, {{name}}!\n\nObrigado por comprar «Yoga: A Arte da Transformação».\n\nO livro abre na aplicação Harmonizer, no separador Perfil. Entre com este mesmo email — aquele que recebeu esta carta. O livro ficará nessa conta, e pode lê-lo em qualquer dispositivo, a partir de onde parou.\n\nAté já no livro!\nSergei Zamkovoi",
    "nl": "Hallo, {{name}}!\n\nDank je voor de aankoop van «Yoga: De Kunst van Verandering».\n\nHet boek opent in de app Harmonizer, op het tabblad Profiel. Log in met hetzelfde e-mailadres — het adres waarop deze brief is aangekomen. Het boek staat dan in dat account, en je kunt het op elk apparaat verder lezen, vanaf waar je was gebleven.\n\nTot in het boek!\nSergei Zamkovoi"
  }$body$::jsonb) as t(k, v)
  where coalesce(
    (select letter_body_i18n->>k from public.payment_catalog
      where provider = 'yookassa' and currency = 'RUB' and tier = 'book'),
    ''
  ) = ''
) body
where c.provider = 'yookassa' and c.currency = 'RUB' and c.tier = 'book';
