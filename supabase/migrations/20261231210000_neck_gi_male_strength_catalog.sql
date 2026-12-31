-- Практикум «Месяц здоровья шеи», учебные курсы «Йога для ЖКТ» и «Мужская сила»:
-- ЮKassa RUB по цене Lava + оффер Lava, автоцепочка курса.
-- product_ref = slug, чтобы после оплаты стартовало обычное прохождение.
-- Виджеты копируют «Учебный курс "Йога и здоровье"».
-- У шеи в благодарности «курса» → «практикума»; у двух курсов текст образца.

insert into public.payment_catalog
  (provider, tier, currency, amount, title, description, product_kind, product_ref,
   lava_offer_id, webinar_credits, webinar_window_days, sort_order,
   letter_subject_i18n, letter_body_i18n, after_pay_mode, automation_id)
select
  'yookassa',
  'course',
  'RUB',
  v.amount,
  v.title,
  v.title,
  'one_time',
  c.slug,
  v.lava_offer_id,
  null,
  null,
  v.sort_order,
  '{}'::jsonb,
  '{}'::jsonb,
  'automation',
  c.automation_id
from public.courses c
join (
  values
    ('month-neck', 9950, 'Практикум "Месяц здоровья шеи"', 'd4b4270e-373c-460f-b5c3-7aa6a692ff1a', 150),
    ('yoga-gi', 4950, 'Учебный курс "Йога для ЖКТ"', '38eb9fb6-f847-497e-9fb8-1a149cc6ca17', 151),
    ('male-strength', 4950, 'Учебный курс "Мужская сила"', 'fc5c7b16-307c-4339-a05e-343abdfede51', 152)
) as v(slug, amount, title, lava_offer_id, sort_order)
  on c.slug = v.slug
join public.email_automations a
  on a.id = c.automation_id
 and a.name = case c.slug
   when 'month-neck' then 'Месяц здоровья шеи'
   when 'yoga-gi' then 'Йога для ЖКТ'
   when 'male-strength' then 'Мужская сила'
 end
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
  case
    when w.slug = 'month-neck' then jsonb_set(
      src.config,
      '{texts,ru,thanksBody}',
      to_jsonb(replace(src.config->'texts'->'ru'->>'thanksBody', 'курса', 'практикума'))
    )
    else src.config
  end,
  true
from public.payment_widgets src
cross join (
  values
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8401'::uuid, 'month-neck'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8402'::uuid, 'yoga-gi'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8403'::uuid, 'male-strength')
) as w(id, slug)
join public.payment_catalog c
  on c.provider = 'yookassa' and c.tier = 'course' and c.currency = 'RUB' and c.product_ref = w.slug
where src.id = '8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8101'
on conflict (id) do nothing;

do $$
declare
  catalog_count int;
  widget_count int;
begin
  select count(*) into catalog_count
  from public.payment_catalog
  where provider = 'yookassa' and tier = 'course' and currency = 'RUB'
    and product_ref in ('month-neck', 'yoga-gi', 'male-strength')
    and after_pay_mode = 'automation'
    and automation_id is not null
    and lava_offer_id is not null;
  if catalog_count <> 3 then
    raise exception 'expected 3 catalog rows, got %', catalog_count;
  end if;

  select count(*) into widget_count
  from public.payment_widgets
  where id in (
    '8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8401',
    '8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8402',
    '8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8403'
  );
  if widget_count <> 3 then
    raise exception 'expected 3 widgets, got %', widget_count;
  end if;
end $$;
