-- Русские вводные письма семи интенсивов: в блоке «Расписание занятий»
-- перед «Каждый день в полночь» абзац про Гармонизатор и вкладку «День».
-- Ссылка https://zamkovoi.yoga/hru/ кликабельна; под абзацем одна пустая строка.
-- Письма en/de/fr/it/es/pt/nl не меняются.

do $$
declare
  needle_amp text := '<strong>4.&nbsp;Расписание занятий</strong><br> Каждый день в полночь';
  needle_nbsp text := '<strong>4.' || chr(160) || 'Расписание занятий</strong><br> Каждый день в полночь';
  insert_amp text :=
    '<strong>4.&nbsp;Расписание занятий</strong><br> '
    || 'Уроки интенсива вы можете просматривать в мобильном приложении "Гармонизатор" во вкладке "День" (достаточно бесплатной версии). Если у вас нет Гармонизатора, перейдите на страницу <a href="https://zamkovoi.yoga/hru/">https://zamkovoi.yoga/hru/</a> , чтобы ознакомиться с его описанием, а также там находятся ссылки на App Store и Google Play для установки Гармонизатора на iPhone или телефон с Android.'
    || '<br> &nbsp;<br> Каждый день в полночь';
  insert_nbsp text :=
    '<strong>4.' || chr(160) || 'Расписание занятий</strong><br> '
    || 'Уроки интенсива вы можете просматривать в мобильном приложении "Гармонизатор" во вкладке "День" (достаточно бесплатной версии). Если у вас нет Гармонизатора, перейдите на страницу <a href="https://zamkovoi.yoga/hru/">https://zamkovoi.yoga/hru/</a> , чтобы ознакомиться с его описанием, а также там находятся ссылки на App Store и Google Play для установки Гармонизатора на iPhone или телефон с Android.'
    || '<br> ' || chr(160) || '<br> Каждый день в полночь';
  rec record;
  updated_count int := 0;
  block_hits int;
  new_blocks jsonb;
begin
  for rec in
    select c.slug, s.id, s.html_body, s.html_body_i18n, s.blocks_i18n
    from public.courses c
    join public.email_automation_steps s on s.id = c.intro_email_step_id
    where c.slug in (
      'intensive-health',
      'intensive-pleasure',
      'intensive-strength',
      'intensive-love',
      'intensive-freedom',
      'intensive-wisdom',
      'intensive-holiness'
    )
    order by c.slug
  loop
    if rec.html_body like '%https://zamkovoi.yoga/hru/%'
       and rec.html_body_i18n->>'ru' like '%https://zamkovoi.yoga/hru/%'
       and rec.blocks_i18n::text like '%https://zamkovoi.yoga/hru/%' then
      updated_count := updated_count + 1;
      continue;
    end if;

    if (length(rec.html_body) - length(replace(rec.html_body, needle_amp, ''))) / length(needle_amp) <> 1 then
      raise exception '%: html_body schedule anchor missing or duplicated', rec.slug;
    end if;
    if (length(rec.html_body_i18n->>'ru') - length(replace(rec.html_body_i18n->>'ru', needle_nbsp, ''))) / length(needle_nbsp) <> 1 then
      raise exception '%: html_body_i18n.ru schedule anchor missing or duplicated', rec.slug;
    end if;

    select count(*) into block_hits
    from jsonb_array_elements(rec.blocks_i18n->'ru') b
    where coalesce(b->>'html', '') like '%' || needle_amp || '%';
    if block_hits <> 1 then
      raise exception '%: blocks_i18n.ru schedule anchor missing or duplicated', rec.slug;
    end if;

    select jsonb_agg(
      case
        when elem->>'type' = 'text' and coalesce(elem->>'html', '') like '%' || needle_amp || '%'
          then jsonb_set(elem, '{html}', to_jsonb(replace(elem->>'html', needle_amp, insert_amp)))
        else elem
      end
      order by ord
    )
    into new_blocks
    from jsonb_array_elements(rec.blocks_i18n->'ru') with ordinality as t(elem, ord);

    update public.email_automation_steps
    set
      html_body = replace(html_body, needle_amp, insert_amp),
      html_body_i18n = jsonb_set(
        html_body_i18n,
        '{ru}',
        to_jsonb(replace(html_body_i18n->>'ru', needle_nbsp, insert_nbsp))
      ),
      blocks_i18n = jsonb_set(blocks_i18n, '{ru}', new_blocks),
      updated_at = now()
    where id = rec.id;

    updated_count := updated_count + 1;
  end loop;

  if updated_count <> 7 then
    raise exception 'expected 7 intensive intro letters, got %', updated_count;
  end if;
end $$;
