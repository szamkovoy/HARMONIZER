-- Восемь практикумов: ЮKassa 9950 ₽ + оффер Lava, автоцепочка курса.
-- product_ref = slug курса, чтобы после оплаты стартовало обычное прохождение.
-- Виджеты копируют «Учебный курс "Йога и здоровье"»; в благодарности «курса» → «практикума».

insert into public.payment_catalog
  (provider, tier, currency, amount, title, description, product_kind, product_ref,
   lava_offer_id, webinar_credits, webinar_window_days, sort_order,
   letter_subject_i18n, letter_body_i18n, after_pay_mode, automation_id)
values
  ('yookassa', 'course', 'RUB', 9950,
   'Практикум "Месяц здоровья"', 'Практикум "Месяц здоровья"',
   'one_time', 'month-health', '8a7690b1-defc-4a76-b0ee-6da996874937',
   null, null, 130, '{}'::jsonb, '{}'::jsonb, 'automation',
   '48f08712-7146-54dc-ad58-e1dc6ae50879'),
  ('yookassa', 'course', 'RUB', 9950,
   'Практикум "Месяц наслаждений"', 'Практикум "Месяц наслаждений"',
   'one_time', 'month-pleasure', 'd4339f76-7e95-4be3-973c-5a3574f72df0',
   null, null, 131, '{}'::jsonb, '{}'::jsonb, 'automation',
   'fc88b943-3e34-558c-bd2f-e84415f7addf'),
  ('yookassa', 'course', 'RUB', 9950,
   'Практикум "Месяц силы"', 'Практикум "Месяц силы"',
   'one_time', 'month-strength', 'd9bd913d-275f-483b-9c95-d39dab6be691',
   null, null, 132, '{}'::jsonb, '{}'::jsonb, 'automation',
   '9c349723-4bed-5d0d-9ad5-60bafc976fca'),
  ('yookassa', 'course', 'RUB', 9950,
   'Практикум "Месяц любви"', 'Практикум "Месяц любви"',
   'one_time', 'month-love', '198ea6f1-334e-4dd5-915f-7b671e886aaf',
   null, null, 133, '{}'::jsonb, '{}'::jsonb, 'automation',
   '58f1f828-87ab-5673-a662-0d8507df9db0'),
  ('yookassa', 'course', 'RUB', 9950,
   'Практикум "Месяц свободы"', 'Практикум "Месяц свободы"',
   'one_time', 'month-freedom', '43325577-cd97-4b52-be26-0b5ca38e3529',
   null, null, 134, '{}'::jsonb, '{}'::jsonb, 'automation',
   '70547a05-45c5-5e2d-92ed-21217d2420e4'),
  ('yookassa', 'course', 'RUB', 9950,
   'Практикум "Месяц мудрости"', 'Практикум "Месяц мудрости"',
   'one_time', 'month-wisdom', '75399ea0-63f1-4ae5-83e0-12fdd14f769b',
   null, null, 135, '{}'::jsonb, '{}'::jsonb, 'automation',
   'c8d573b8-9dbf-57ad-a435-76e3ce0fcc69'),
  ('yookassa', 'course', 'RUB', 9950,
   'Практикум "Месяц святости"', 'Практикум "Месяц святости"',
   'one_time', 'month-holiness', '13818a40-4653-4c97-ad71-20777af37298',
   null, null, 136, '{}'::jsonb, '{}'::jsonb, 'automation',
   '4b493ec4-2624-543b-891b-d5068faefd89'),
  ('yookassa', 'course', 'RUB', 9950,
   'Практикум "Месяц М+Ж"', 'Практикум "Месяц М+Ж"',
   'one_time', 'month-male-female', '5d460e99-1932-4769-8b63-fde6504800b9',
   null, null, 137, '{}'::jsonb, '{}'::jsonb, 'automation',
   '16094c0f-ae0c-585d-8bbd-6ce49bb2174c')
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
    to_jsonb(replace(src.config->'texts'->'ru'->>'thanksBody', 'курса', 'практикума'))
  ),
  true
from public.payment_widgets src
cross join (
  values
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8201'::uuid, 'month-health'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8202'::uuid, 'month-pleasure'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8203'::uuid, 'month-strength'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8204'::uuid, 'month-love'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8205'::uuid, 'month-freedom'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8206'::uuid, 'month-wisdom'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8207'::uuid, 'month-holiness'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8208'::uuid, 'month-male-female')
) as w(id, slug)
join public.payment_catalog c
  on c.provider = 'yookassa' and c.tier = 'course' and c.currency = 'RUB' and c.product_ref = w.slug
where src.id = '8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8101'
on conflict (id) do nothing;
