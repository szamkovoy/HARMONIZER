-- Восемь месячных курсов: ЮKassa RUB + оффер Lava, без письма каталога.
-- После оплаты запускается автоцепочка курса (обычное прохождение).
-- Несколько курсов делят tier=course и различаются product_ref (slug).

alter table public.payment_catalog
  add column if not exists product_ref text not null default '';

alter table public.payment_catalog
  add column if not exists after_pay_mode text not null default 'letter';

alter table public.payment_catalog
  add column if not exists automation_id uuid references public.email_automations(id) on delete set null;

comment on column public.payment_catalog.product_ref is
  'Доп. ключ SKU: slug курса при tier=course; пусто у остальных продуктов.';
comment on column public.payment_catalog.after_pay_mode is
  'letter — одиночное письмо каталога; automation — автоцепочка automation_id.';
comment on column public.payment_catalog.automation_id is
  'Автоцепочка после оплаты, если after_pay_mode=automation.';

alter table public.payment_catalog drop constraint if exists payment_catalog_after_pay_mode_check;
alter table public.payment_catalog
  add constraint payment_catalog_after_pay_mode_check
  check (after_pay_mode in ('letter', 'automation'));

alter table public.payment_catalog drop constraint if exists payment_catalog_automation_required;
alter table public.payment_catalog
  add constraint payment_catalog_automation_required
  check (after_pay_mode <> 'automation' or automation_id is not null);

alter table public.payment_catalog drop constraint if exists payment_catalog_provider_tier_currency_key;
alter table public.payment_catalog drop constraint if exists payment_catalog_provider_tier_currency_ref_key;
alter table public.payment_catalog
  add constraint payment_catalog_provider_tier_currency_ref_key
  unique (provider, tier, currency, product_ref);

alter table public.payment_catalog drop constraint if exists payment_catalog_tier_check;
alter table public.payment_catalog
  add constraint payment_catalog_tier_check
  check (tier in (
    'oracle', 'master', 'webinar', 'webinar_pack', 'book',
    'spb_practicum', 'surcharge', 'yoga_course',
    'diagnostics', 'consultation', 'healing_session', 'talk_30',
    'course'
  ));

alter table public.payment_contracts drop constraint if exists payment_contracts_tier_check;
alter table public.payment_contracts
  add constraint payment_contracts_tier_check
  check (tier in (
    'oracle', 'master', 'webinar', 'webinar_pack', 'book',
    'spb_practicum', 'surcharge', 'yoga_course',
    'diagnostics', 'consultation', 'healing_session', 'talk_30',
    'course'
  ));

create index if not exists idx_payment_catalog_automation
  on public.payment_catalog (automation_id)
  where automation_id is not null;

-- Подготовка обычного прохождения после оплаты. Повтор того же контракта
-- возвращает ту же запись. Пока доступ по курсу ещё действует, второе
-- прохождение не создаётся.
create or replace function public.prepare_course_purchase(
  p_user_id uuid,
  p_slug text,
  p_timezone text,
  p_email text,
  p_source_key text
) returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid;
  v_email text := lower(trim(p_email));
  v_tz text := coalesce(nullif(trim(p_timezone), ''), 'Europe/Moscow');
begin
  if p_user_id is null then raise exception 'User required'; end if;
  if v_email is null or v_email = '' then raise exception 'Email required'; end if;
  if p_source_key is null or trim(p_source_key) = '' then raise exception 'Source key required'; end if;
  if not exists(select 1 from pg_timezone_names where name = v_tz) then
    v_tz := 'Europe/Moscow';
  end if;
  if not exists(select 1 from courses where slug = p_slug) then
    raise exception 'Course not found';
  end if;

  select id into v_id from course_enrollments where source_key = p_source_key;
  if v_id is not null then return v_id; end if;

  select id into v_id
  from course_enrollments
  where user_id = p_user_id
    and course_slug = p_slug
    and mode = 'normal'
    and status = 'active'
    and access_until > now()
  order by started_at desc
  limit 1;
  if v_id is not null then return v_id; end if;

  insert into course_enrollments(course_slug, user_id, buyer_email, source_key, timezone, mode)
  values (p_slug, p_user_id, v_email, p_source_key, v_tz, 'normal')
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.prepare_course_purchase(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.prepare_course_purchase(uuid, text, text, text, text) to service_role, postgres;

create or replace function public.revoke_course_purchase(p_source_key text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_id uuid;
begin
  update course_enrollments
  set status = 'revoked', mail_paused = true, next_mail_at = null
  where source_key = p_source_key and status in ('prepared', 'active')
  returning id into v_id;
  if v_id is not null then
    update email_automation_enrollments
    set status = 'cancelled', updated_at = now()
    where course_enrollment_id = v_id and status = 'active';
  end if;
  return v_id;
end $$;

revoke all on function public.revoke_course_purchase(text) from public, anon, authenticated;
grant execute on function public.revoke_course_purchase(text) to service_role, postgres;

insert into public.payment_catalog
  (provider, tier, currency, amount, title, description, product_kind, product_ref,
   lava_offer_id, webinar_credits, webinar_window_days, sort_order,
   letter_subject_i18n, letter_body_i18n, after_pay_mode, automation_id)
values
  ('yookassa', 'course', 'RUB', 20000,
   'Учебный курс "Йога и здоровье"', 'Учебный курс "Йога и здоровье"',
   'one_time', 'yoga-health', '19fb1d8c-1361-4881-b206-577f9a534a0d',
   null, null, 120, '{}'::jsonb, '{}'::jsonb, 'automation',
   'f4122683-07c0-518b-9102-9a066771750e'),
  ('yookassa', 'course', 'RUB', 20000,
   'Учебный курс "Йога плюс женственность"', 'Учебный курс "Йога плюс женственность"',
   'one_time', 'yoga-femininity', 'ce8af344-5d2d-48b6-96df-3c313505f9e3',
   null, null, 121, '{}'::jsonb, '{}'::jsonb, 'automation',
   'cc38b0df-a057-5d15-b332-8173827e867c'),
  ('yookassa', 'course', 'RUB', 20000,
   'Учебный курс "Мистерия взаимоотношений"', 'Учебный курс "Мистерия взаимоотношений"',
   'one_time', 'tantra-mystery', '7979e0d5-91b2-4d2f-b2cc-fa8a41be270b',
   null, null, 122, '{}'::jsonb, '{}'::jsonb, 'automation',
   '22445b31-b0b5-5beb-9bd7-1916852d47e4'),
  ('yookassa', 'course', 'RUB', 20000,
   'Учебный курс "Осуществи мечту"', 'Учебный курс "Осуществи мечту"',
   'one_time', 'make-dream', '414f3bb2-b767-4f79-8035-db077a971ff6',
   null, null, 123, '{}'::jsonb, '{}'::jsonb, 'automation',
   '78e9961e-3d98-5d62-88e1-549dc368d658'),
  ('yookassa', 'course', 'RUB', 20000,
   'Учебный курс "Планета любви"', 'Учебный курс "Планета любви"',
   'one_time', 'planet-love', '18049679-f56c-45c7-ba46-7eafb79b251e',
   null, null, 124, '{}'::jsonb, '{}'::jsonb, 'automation',
   'ed7696a9-2db4-5bd7-9c4d-6e955fa51382'),
  ('yookassa', 'course', 'RUB', 20000,
   'Учебный курс "Источник творческой силы"', 'Учебный курс "Источник творческой силы"',
   'one_time', 'creative-power', '97654981-6eb4-4a69-941e-dbd829b445f2',
   null, null, 125, '{}'::jsonb, '{}'::jsonb, 'automation',
   'd3e87098-434d-5d28-a72f-e0044dc2000e'),
  ('yookassa', 'course', 'RUB', 20000,
   'Учебный курс "36 шагов йоги"', 'Учебный курс "36 шагов йоги"',
   'one_time', 'yoga-36-steps', '453cbfd3-4386-4922-a848-1f141ffd2261',
   null, null, 126, '{}'::jsonb, '{}'::jsonb, 'automation',
   'cd11af17-b1b4-5667-b557-f41408cf2fce'),
  ('yookassa', 'course', 'RUB', 20000,
   'Учебный курс "Путь души"', 'Учебный курс "Путь души"',
   'one_time', 'soul-path', 'a7d8c0d1-d914-4f67-a2d7-ae55da9ee00f',
   null, null, 127, '{}'::jsonb, '{}'::jsonb, 'automation',
   '520d59be-179a-5ce6-aabf-a73d9a85992a')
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

-- Виджеты: копия «Диагностика», только русский текст благодарности.
insert into public.payment_widgets (id, title, catalog_id, config, active)
select
  w.id,
  c.title,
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
      "ru": {
        "button": "ЗАПИСАТЬСЯ",
        "thanksTitle": "Благодарю вас за оплату!",
        "thanksBody": "В течение нескольких минут вы получите от меня вводное письмо с первым уроком курса. Если письмо не придёт, проверьте в почтовой программе папки \"спам\", \"промоакции\" и т.п. Если найти моё письмо вам не удастся, напишите мне об этом на sergei@zamkovoi.yoga"
      }
    },
    "elements": [
      {"type": "title", "visible": false},
      {"type": "text", "visible": false},
      {"type": "method", "visible": true},
      {"type": "price", "visible": true},
      {"type": "name", "visible": true},
      {"type": "email", "visible": true},
      {"type": "button", "visible": true},
      {"type": "footer", "visible": true}
    ],
    "successUrl": null,
    "paymentMode": "choice",
    "requireName": true,
    "defaultLocale": "ru"
  }$cfg$::jsonb,
  true
from (
  values
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8101'::uuid, 'yoga-health'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8102'::uuid, 'yoga-femininity'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8103'::uuid, 'tantra-mystery'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8104'::uuid, 'make-dream'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8105'::uuid, 'planet-love'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8106'::uuid, 'creative-power'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8107'::uuid, 'yoga-36-steps'),
    ('8c1a4e20-6b31-4d9a-9f12-0a7c3e5b8108'::uuid, 'soul-path')
) as w(id, slug)
join public.payment_catalog c
  on c.provider = 'yookassa' and c.tier = 'course' and c.currency = 'RUB' and c.product_ref = w.slug
on conflict (id) do nothing;
