/**
 * Builds supabase/migrations/20261204160000_given_name_aliases.sql
 * from docs/04_workspace/given_name_dictionary.review.md.
 *
 *   node scripts/build-given-name-migration.mjs
 */
import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const review = readFileSync(join(root, "docs/04_workspace/given_name_dictionary.review.md"), "utf8");
const lines = review.split("\n");

function sectionOf(lineNo) {
  let current = "";
  for (let i = 0; i < lineNo; i++) {
    const m = lines[i].match(/^##\s+(.+)/);
    if (m) current = m[1];
  }
  return current;
}

const aliases = new Map();
const patches = [];

function addAlias(source, form) {
  const key = source.trim().replace(/\s+/g, " ").toLowerCase();
  const next = form.trim();
  if (!key || !next || next === "оставить") return;
  const prev = aliases.get(key);
  if (prev && prev !== next) throw new Error(`conflict ${key}: ${prev} vs ${next}`);
  aliases.set(key, next);
}

function assignedLast(rest) {
  const quoted = rest.match(/фамилия «([^»]+)»/);
  if (quoted) return quoted[1].trim();
  const colon = rest.match(/фамилия:\s*([^.\n]+)/);
  if (colon) return colon[1].trim();
  return null;
}

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const section = sectionOf(i);
  if (section.startsWith("1.")) {
    const m = line.match(/^\- \*\*.+\*\* — .+\. Написания: (.+)\.$/);
    if (!m) continue;
    const form = line.match(/^\- \*\*(.+?)\*\*/)[1];
    for (const part of m[1].split(", ")) {
      const name = part.replace(/ \d+$/, "").trim();
      addAlias(name, form);
    }
  } else if (section.startsWith("3.")) {
    const m = line.match(/^\- (.+?) — \d+.*? → (.+)$/);
    if (!m) continue;
    const form = m[2].trim();
    if (form !== "оставить") addAlias(m[1].trim(), form);
  } else if (section.startsWith("4.")) {
    const m = line.match(/^\- (.+?) — \d+ → ([^—]+?)(?: — .+)?$/);
    if (!m) continue;
    const source = m[1].trim();
    const form = m[2].trim();
    if (form === "оставить") continue;
    if (source === "Maйер") continue;
    addAlias(source, form);
  } else if (section.startsWith("5.")) {
    const multi = line.match(/^\- «(.+?)» → имя «(.+?)»(.*)$/);
    const one = line.match(/^\- ([^«].+?) → имя «(.+?)»(.*)$/);
    const m = multi || one;
    if (!m) continue;
    const source = m[1].trim().replace(/\s+/g, " ");
    const name = m[2].trim();
    const last = assignedLast(m[3] || "");
    patches.push({ source, name, last });
    const oneToken = !source.includes(" ");
    const surnameSwap = new Set(["Nikitenko", "Perevozova", "Jumaeva", "Maйер"]);
    if (oneToken && !surnameSwap.has(source)) addAlias(source, name);
  } else if (section.startsWith("6.")) {
    const m = line.match(/^\- (.+?) → (.+)$/);
    if (!m) continue;
    addAlias(m[1].trim(), m[2].trim());
  } else if (section.startsWith("7.")) {
    const m = line.match(/^\- (.+?) → ([^—(]+?)(?:\s+\(|$)/);
    if (!m) continue;
    addAlias(m[1].trim(), m[2].trim());
  }
}

addAlias("eldvin2007", "Элдвин");
addAlias("yanavoron777", "Яна");

const FROM = "ABEKMHOPCTYXaeopcxy";
const TO = "АВЕКМНОРСТУХаеорсху";
if ([...FROM].length !== [...TO].length) {
  throw new Error(`lookalike length ${[...FROM].length} vs ${[...TO].length}`);
}

function sqlStr(s) {
  return "'" + s.replace(/'/g, "''") + "'";
}

const aliasRows = [...aliases.entries()].sort((a, b) => a[0].localeCompare(b[0], "ru"));
const values = aliasRows.map(([k, v]) => `  (${sqlStr(k)}, ${sqlStr(v)})`).join(",\n");

const patchSql = patches
  .map((p) => {
    const sets = [`display_name = ${sqlStr(p.name)}`];
    if (p.last) sets.push(`last_name = ${sqlStr(p.last)}`);
    const cond = p.last
      ? `(display_name is distinct from ${sqlStr(p.name)} or last_name is distinct from ${sqlStr(p.last)})`
      : `display_name is distinct from ${sqlStr(p.name)}`;
    return `update public.users
set ${sets.join(", ")}
where regexp_replace(btrim(display_name), '\\s+', ' ', 'g') = ${sqlStr(p.source)}
  and ${cond};`;
  })
  .join("\n\n");

const sql = `-- Agreed mailing names: exact dictionary + one-time cleanup.
-- Russian profile only for dictionary hits. Two-word and surname swaps are
-- one-time row fixes from the reviewed list, not a general splitter.
-- Future writes: BEFORE trigger when display_name changes and locale is ru,
-- or when locale arrives as ru from empty. Switching en→ru does not rewrite.

create table if not exists public.given_name_aliases (
  source_key text primary key,
  display_form text not null
);

comment on table public.given_name_aliases is
  'Exact given-name form for a Russian profile. Lookup key is lower(trimmed name). Missing key means leave the typed name.';

alter table public.given_name_aliases enable row level security;

revoke all on table public.given_name_aliases from public, anon, authenticated;

insert into public.given_name_aliases (source_key, display_form) values
${values}
on conflict (source_key) do update set display_form = excluded.display_form;

create or replace function public.normalize_given_name(p_name text, p_locale text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  raw text;
  key text;
  hit text;
  folded text;
  ch text;
  latin_ok boolean := true;
  has_cyr boolean := false;
  look_from constant text := ${sqlStr(FROM)};
  look_to constant text := ${sqlStr(TO)};
begin
  if p_name is null then
    return null;
  end if;
  raw := regexp_replace(btrim(p_name), '\\s+', ' ', 'g');
  if raw = '' or coalesce(p_locale, '') <> 'ru' then
    return raw;
  end if;

  key := lower(raw);
  select a.display_form into hit from public.given_name_aliases a where a.source_key = key;
  if hit is not null then
    return hit;
  end if;

  if raw ~ '[А-Яа-яЁёІіЇїЄєҐґ]' then
    has_cyr := true;
    for i in 1..char_length(raw) loop
      ch := substr(raw, i, 1);
      if ch ~ '[A-Za-z]' and strpos(look_from, ch) = 0 then
        latin_ok := false;
        exit;
      end if;
    end loop;
  end if;

  if has_cyr and latin_ok and raw ~ '[A-Za-z]' then
    folded := translate(raw, look_from, look_to);
    if folded is distinct from raw then
      select a.display_form into hit
      from public.given_name_aliases a
      where a.source_key = lower(folded);
      if hit is not null then
        return hit;
      end if;
      return folded;
    end if;
  end if;

  return raw;
end;
$$;

comment on function public.normalize_given_name(text, text) is
  'Russian profile: exact given_name_aliases hit, else fold Latin lookalikes inside an already Cyrillic name. Other locales and unknown Latin names stay as typed.';

revoke all on function public.normalize_given_name(text, text) from public, anon, authenticated;

create or replace function public.users_normalize_given_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  apply boolean := false;
begin
  if tg_op = 'INSERT' then
    apply := new.locale = 'ru';
  elsif new.display_name is distinct from old.display_name and new.locale = 'ru' then
    apply := true;
  elsif new.locale = 'ru'
    and old.locale is null
    and new.display_name is not distinct from old.display_name then
    apply := true;
  end if;

  if apply then
    new.display_name := public.normalize_given_name(new.display_name, 'ru');
  end if;
  return new;
end;
$$;

comment on function public.users_normalize_given_name() is
  'On name write with locale ru, or when locale first becomes ru from empty. A later switch from another language does not rewrite the name.';

revoke all on function public.users_normalize_given_name() from public, anon, authenticated;

drop trigger if exists users_normalize_given_name on public.users;
create trigger users_normalize_given_name
  before insert or update of display_name, locale on public.users
  for each row
  execute function public.users_normalize_given_name();

-- One-time splits and surname/name swaps from the reviewed list.
${patchSql}

-- Dictionary pass for Russian profiles (single names, homoglyphs, typos, nicks).
update public.users u
set display_name = public.normalize_given_name(u.display_name, 'ru')
where u.locale = 'ru'
  and u.display_name is distinct from public.normalize_given_name(u.display_name, 'ru');

do $$
begin
  if public.normalize_given_name('Olga', 'ru') is distinct from 'Ольга' then
    raise exception 'Olga';
  end if;
  if public.normalize_given_name('olga', 'ru') is distinct from 'Ольга' then
    raise exception 'olga';
  end if;
  if public.normalize_given_name('Olga', 'en') is distinct from 'Olga' then
    raise exception 'en locale';
  end if;
  if public.normalize_given_name('Daiva', 'ru') is distinct from 'Daiva' then
    raise exception 'Daiva';
  end if;
  if public.normalize_given_name('Lisa', 'ru') is distinct from 'Lisa' then
    raise exception 'Lisa';
  end if;
  if public.normalize_given_name('Oльга', 'ru') is distinct from 'Ольга' then
    raise exception 'homoglyph';
  end if;
  if public.normalize_given_name('Aлена', 'ru') is distinct from 'Алёна' then
    raise exception 'Aлена';
  end if;
  if public.normalize_given_name('Ольгв', 'ru') is distinct from 'Ольга' then
    raise exception 'typo';
  end if;
  if public.normalize_given_name('eldvin2007', 'ru') is distinct from 'Элдвин' then
    raise exception 'eldvin';
  end if;
  if public.normalize_given_name('yanavoron777', 'ru') is distinct from 'Яна' then
    raise exception 'yana';
  end if;
  if public.normalize_given_name('Иван', 'ru') is distinct from 'Иван' then
    raise exception 'cyrillic';
  end if;
  if public.normalize_given_name('Nicolae', 'ru') is distinct from 'Николай' then
    raise exception 'Nicolae';
  end if;
end $$;
`;

const out = join(root, "supabase/migrations/20261204160000_given_name_aliases.sql");
writeFileSync(out, sql);
console.log(JSON.stringify({
  aliases: aliases.size,
  patches: patches.length,
  patchWithLast: patches.filter((p) => p.last).length,
  eldvin: aliases.get("eldvin2007"),
  yana: aliases.get("yanavoron777"),
  lisa: aliases.get("lisa") || "(keep)",
  nicolae: aliases.get("nicolae"),
  sashka: aliases.get("sashka"),
  out,
}, null, 2));
console.log("--- patches ---");
for (const p of patches) console.log(`${p.source} => ${p.name}${p.last ? " / " + p.last : ""}`);
