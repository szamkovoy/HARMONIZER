-- Электронная книга: в названии каталога ЮKassa появляется «(электронная)».
-- Оффер Lava уже 4e43fbc1-a37c-43bb-a7eb-e1f8764217c2 — это offers[].id продукта
-- fcf3a2e8-132b-4049-bf63-9c796dcda0bb. Английское имя в Lava не меняем.

update public.payment_catalog
set
  title = 'Книга «Йога — путь волшебника» (электронная)',
  lava_offer_id = '4e43fbc1-a37c-43bb-a7eb-e1f8764217c2',
  updated_at = now()
where provider = 'yookassa'
  and tier = 'book'
  and currency = 'RUB';
