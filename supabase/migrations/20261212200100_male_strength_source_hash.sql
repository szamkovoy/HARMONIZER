-- Align courses.source_hash with final author MD after import metadata lines.
update public.courses
set source_hash = 'd8cc7fd93b14f57771cc6bd46673d163f45216e5c461ebdfacf2e03de88c1c64'
where slug = 'male-strength';