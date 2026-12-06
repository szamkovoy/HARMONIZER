-- Replace the planet-love letter header with the light author logo (600×382).
-- Starts no enrolments and sends no email.
begin;

update public.email_automation_steps s
set
  html_body = replace(s.html_body, 'https://harmonizer.zamkovoi.yoga/email-cdn/email-assets/courses/planet-love/planet-love_email-c7abdf2b52eb.png', 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/planet-love/planet-love_email-73f1ca19bdb8.png'),
  html_body_i18n = replace(s.html_body_i18n::text, 'https://harmonizer.zamkovoi.yoga/email-cdn/email-assets/courses/planet-love/planet-love_email-c7abdf2b52eb.png', 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/planet-love/planet-love_email-73f1ca19bdb8.png')::jsonb,
  blocks_i18n = replace(s.blocks_i18n::text, 'https://harmonizer.zamkovoi.yoga/email-cdn/email-assets/courses/planet-love/planet-love_email-c7abdf2b52eb.png', 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/planet-love/planet-love_email-73f1ca19bdb8.png')::jsonb
from public.courses c
where s.automation_id = c.automation_id
  and c.slug = 'planet-love';

update public.courses
set source_hash = '263a881ee4f9fc0e0a9a589480bec377153e4f0e8597b12b3353f5a2fc9bae90'
where slug = 'planet-love';

insert into public.email_assets(path, public_url)
values (
  'courses/planet-love/planet-love_email-73f1ca19bdb8.png',
  'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/planet-love/planet-love_email-73f1ca19bdb8.png'
)
on conflict (path) do update set public_url = excluded.public_url;

commit;
