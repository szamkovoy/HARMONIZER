-- Replace the creative-power letter header with the author logo (600×254).
-- Starts no enrolments and sends no email.
begin;

update public.email_automation_steps
set
  html_body = replace(html_body, 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/creative-power/creative-power_email-245b258bc5cb.png', 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/creative-power/creative-power_email-770a4e25394f.png'),
  html_body_i18n = replace(html_body_i18n::text, 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/creative-power/creative-power_email-245b258bc5cb.png', 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/creative-power/creative-power_email-770a4e25394f.png')::jsonb,
  blocks_i18n = replace(blocks_i18n::text, 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/creative-power/creative-power_email-245b258bc5cb.png', 'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/creative-power/creative-power_email-770a4e25394f.png')::jsonb
where automation_id = 'd3e87098-434d-5d28-a72f-e0044dc2000e';

update public.courses
set source_hash = '1718faf8fcaafdeb6b04f234b5b9d0863cd82c75737ac6b825b7591b2acf332e'
where slug = 'creative-power';

insert into public.email_assets(path, public_url)
values (
  'courses/creative-power/creative-power_email-770a4e25394f.png',
  'https://vsdmphhczmcgfrvbwodp.supabase.co/storage/v1/object/public/email-assets/courses/creative-power/creative-power_email-770a4e25394f.png'
)
on conflict (path) do update set public_url = excluded.public_url;

commit;
