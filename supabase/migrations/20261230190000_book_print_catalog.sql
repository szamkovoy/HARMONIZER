-- Типографская книга: отдельный SKU, доставка по России.
-- Не tier=book: покупка не открывает электронную книгу в приложении.
-- ЮKassa 2500 ₽, оффер Lava b975baa5-d5c0-4368-8576-bc1c36b0a1ed (25 € / 25 $).
-- После оплаты — одиночное письмо с просьбой прислать адрес.

alter table public.payment_catalog drop constraint if exists payment_catalog_tier_check;
alter table public.payment_catalog
  add constraint payment_catalog_tier_check
  check (tier in (
    'oracle', 'master', 'webinar', 'webinar_pack', 'book', 'book_print',
    'spb_practicum', 'surcharge', 'yoga_course',
    'diagnostics', 'consultation', 'healing_session', 'talk_30',
    'course'
  ));

alter table public.payment_contracts drop constraint if exists payment_contracts_tier_check;
alter table public.payment_contracts
  add constraint payment_contracts_tier_check
  check (tier in (
    'oracle', 'master', 'webinar', 'webinar_pack', 'book', 'book_print',
    'spb_practicum', 'surcharge', 'yoga_course',
    'diagnostics', 'consultation', 'healing_session', 'talk_30',
    'course'
  ));

insert into public.payment_catalog
  (provider, tier, currency, amount, title, description, product_kind, product_ref,
   lava_offer_id, webinar_credits, webinar_window_days, sort_order,
   letter_subject_i18n, letter_body_i18n, after_pay_mode, automation_id)
values (
  'yookassa',
  'book_print',
  'RUB',
  2500,
  'Книга «Йога — путь волшебника» (типографская)',
  'Книга «Йога — путь волшебника» (типографская)',
  'one_time',
  '',
  'b975baa5-d5c0-4368-8576-bc1c36b0a1ed',
  null,
  null,
  51,
  jsonb_build_object('ru', $sru$Книга «Йога - путь волшебника»$sru$),
  jsonb_build_object(
    'ru',
    $bru$Здравствуйте, {{name}}!

Я рад, что вас заинтересовала моя книга «Йога - путь волшебника»!

Чтобы я выслал вам её по почте, пожалуйста, сообщите мне следующие данные:
1. ФИО получателя (полностью)
2. Адрес получателя, включая почтовый индекс
3. Номер телефона получателя (почта требует его указывать)

Сразу после отправления книги я пришлю вам номер почтового сопровождения, чтобы вы могли отслеживать процесс доставки вам книги.

Всех благ!
Сергей Замковой$bru$
  ),
  'letter',
  null
)
on conflict (provider, tier, currency, product_ref) do update
set amount = excluded.amount,
    title = excluded.title,
    description = excluded.description,
    product_kind = excluded.product_kind,
    lava_offer_id = excluded.lava_offer_id,
    sort_order = excluded.sort_order,
    letter_subject_i18n = excluded.letter_subject_i18n,
    letter_body_i18n = excluded.letter_body_i18n,
    after_pay_mode = excluded.after_pay_mode,
    automation_id = excluded.automation_id,
    active = true,
    updated_at = now();

-- Виджет: оформление как у «Книга (электронная)», тексты про типографскую доставку.
insert into public.payment_widgets (id, title, catalog_id, config, active)
select
  'b4e8c2a1-9d70-4f3a-8c15-6e2b9d4a7f01'::uuid,
  'Книга (типографская)',
  c.id,
  jsonb_set(
    src.config,
    '{texts}',
    jsonb_build_object(
      'ru',
      jsonb_build_object(
        'title', 'Йога — путь волшебника',
        'text', 'Типографская книга. Доставка только по России. После оплаты придёт письмо: ответьте на него с адресом, и я вышлю книгу.',
        'button', 'Купить книгу',
        'thanksTitle', 'Спасибо за книгу!',
        'thanksBody', 'Письмо придёт на этот адрес. Ответьте на него с ФИО, адресом и телефоном получателя — после этого я вышлю книгу.'
      )
    )
  ),
  true
from public.payment_catalog c
join public.payment_widgets src
  on src.id = 'a7e3c1b4-6d20-4f8a-9c55-1b2e8d4f0a61'::uuid
where c.provider = 'yookassa' and c.currency = 'RUB' and c.tier = 'book_print'
on conflict (id) do nothing;
