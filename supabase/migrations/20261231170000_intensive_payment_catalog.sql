-- Семь интенсивов: ЮKassa 9950 ₽ + оффер Lava, автоцепочка курса.
-- product_ref = slug интенсива, чтобы после оплаты стартовало обычное прохождение.
-- Виджеты копируют «Учебный курс "Йога и здоровье"» с новым текстом благодарности.

insert into public.payment_catalog
  (provider, tier, currency, amount, title, description, product_kind, product_ref,
   lava_offer_id, webinar_credits, webinar_window_days, sort_order,
   letter_subject_i18n, letter_body_i18n, after_pay_mode, automation_id)
values
  ('yookassa', 'course', 'RUB', 9950,
   'Интенсив "Здоровье"', 'Интенсив "Здоровье"',
   'one_time', 'intensive-health', '965275db-7030-46a8-bb18-e21bf2d8a2cb',
   null, null, 140, '{}'::jsonb, '{}'::jsonb, 'automation',
   'd58ce8c7-1c5c-5bc9-afe8-8ed2af190918'),
  ('yookassa', 'course', 'RUB', 9950,
   'Интенсив "Наслаждения"', 'Интенсив "Наслаждения"',
   'one_time', 'intensive-pleasure', 'dd1ed7e9-f431-4f11-b8bc-70ae0de4a77d',
   null, null, 141, '{}'::jsonb, '{}'::jsonb, 'automation',
   '1dfe9e9e-a458-5a4a-b8ce-0b90014a21a1'),
  ('yookassa', 'course', 'RUB', 9950,
   'Интенсив "Сила"', 'Интенсив "Сила"',
   'one_time', 'intensive-strength', 'a841bf76-dbfc-4187-9aa5-416805ff53cc',
   null, null, 142, '{}'::jsonb, '{}'::jsonb, 'automation',
   '7e7632e2-2733-597f-8534-d452861c4787'),
  ('yookassa', 'course', 'RUB', 9950,
   'Интенсив "Любовь"', 'Интенсив "Любовь"',
   'one_time', 'intensive-love', 'af1b0fea-6870-46de-a652-3846565e9766',
   null, null, 143, '{}'::jsonb, '{}'::jsonb, 'automation',
   '64a63d96-175c-57fa-b68c-dee5a7a34574'),
  ('yookassa', 'course', 'RUB', 9950,
   'Интенсив "Свобода"', 'Интенсив "Свобода"',
   'one_time', 'intensive-freedom', '46836a3c-7412-4b26-9743-609089bf1414',
   null, null, 144, '{}'::jsonb, '{}'::jsonb, 'automation',
   '7f26d6e1-13b8-5231-b70a-07f83bba3f2b'),
  ('yookassa', 'course', 'RUB', 9950,
   'Интенсив "Мудрость"', 'Интенсив "Мудрость"',
   'one_time', 'intensive-wisdom', '9640e2f0-4751-4acf-8eb6-8d5db0ab61be',
   null, null, 145, '{}'::jsonb, '{}'::jsonb, 'automation',
   'f23e4f0e-edc3-552e-86a8-ab4c8388bde0'),
  ('yookassa', 'course', 'RUB', 9950,
   'Интенсив "Святость"', 'Интенсив "Святость"',
   'one_time', 'intensive-holiness', '1f49e6bd-5f19-4082-98ea-9b0b4b73d703',
   null, null, 146, '{}'::jsonb, '{}'::jsonb, 'automation',
   '5fd092ed-e49e-5482-9537-2b9073440a4a')
on conflict (provider, tier, currency, product_ref) do update
set amount = excluded.amount,
    title = excluded.title,
    description = excluded.description,
    product_kind = excluded.product_kind,
    lava_offer_id = excluded.lava_offer_id,
    sort_order = excluded.sort_order,
    after_pay_mode = excluded.after_pay_mode,
    automation_id = excluded.automation_id,
    letter_subject_i18n = excluded.letter_subject_i18n,
    letter_body_i18n = excluded.letter_body_i18n,
    active = true,
    updated_at = now();

insert into public.payment_widgets (id, title, catalog_id, config, active)
select
  w.id,
  c.title,
  c.id,
  jsonb_set(
    src.config,
    '{texts,ru,thanksBody}',
    to_jsonb('В течение нескольких минут вы получите от меня письмо с инструкцией по данному интенсиву. Обязательно прочитайте его, чтобы понимать как проходить интенсив. Если письмо не придёт, проверьте в почтовой программе папки "спам", "промоакции" и т.п. Если найти моё письмо вам не удастся, напишите мне об этом на sergei@zamkovoi.yoga'::text)
  ),
  true
from public.payment_widgets src
cross join (
  values
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8301'::uuid, 'intensive-health'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8302'::uuid, 'intensive-pleasure'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8303'::uuid, 'intensive-strength'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8304'::uuid, 'intensive-love'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8305'::uuid, 'intensive-freedom'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8306'::uuid, 'intensive-wisdom'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8307'::uuid, 'intensive-holiness')
) as w(id, slug)
join public.payment_catalog c
  on c.provider = 'yookassa' and c.tier = 'course' and c.currency = 'RUB' and c.product_ref = w.slug
where src.id = '8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8101'
on conflict (id) do nothing;
