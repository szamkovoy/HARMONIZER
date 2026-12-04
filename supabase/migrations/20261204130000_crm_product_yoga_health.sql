-- GetCourse group for «Йога и здоровье» (export column id:date, group 1606344).
-- Card chip only. Does not create a course_enrollments row.

insert into public.crm_products (slug, title, sort_order)
values ('yoga_health', 'Йога и здоровье', 205)
on conflict (slug) do update
set title = excluded.title,
    sort_order = excluded.sort_order;

insert into public.crm_product_legacy_ids (legacy_group_id, product_id)
select 1606344, p.id
from public.crm_products p
where p.slug = 'yoga_health'
on conflict (legacy_group_id) do update
set product_id = excluded.product_id;
