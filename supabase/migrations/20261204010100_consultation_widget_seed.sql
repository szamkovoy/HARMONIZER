-- Separate embed for asynchronous questions. The existing diagnostics widget stays live.
insert into public.payment_widgets (id, title, catalog_id, config)
select '725fc5a1-f9e2-46ee-8c82-c3a856c9f768'::uuid,
       'Диагностика — вопрос перед оплатой', c.id, '{"consultation":true}'::jsonb
from public.payment_catalog c
where c.provider = 'yookassa' and c.currency = 'RUB' and c.tier = 'diagnostics'
on conflict (id) do nothing;
