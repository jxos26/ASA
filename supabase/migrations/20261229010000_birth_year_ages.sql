-- Age limits go by birth year, as junior badminton posters do: "9 & under (2018)" means born in 2018 or later.
-- A player's age is the age they turn in the year the tournament starts. Safe to run more than once.

create or replace function asa._entry_problem(c asa.categories, t asa.tournaments, p1 asa.players, p2 asa.players) returns text
language plpgsql stable set search_path = '' as $$
declare ref date := coalesce(t.starts_on, current_date); pl asa.players; ages int; males int := 0; females int := 0;
begin
  if c.discipline = 'doubles' and p2.full_name is null then return 'This is a doubles category: add a partner.'; end if;
  if c.discipline = 'singles' and p2.full_name is not null then return 'This is a singles category: register one player.'; end if;
  foreach pl in array array[p1, p2] loop
    continue when pl.full_name is null;
    if (c.min_age is not null or c.max_age is not null) and pl.birth_date is null then
      return format('%s: enter a date of birth.', pl.full_name);
    end if;
    if pl.birth_date is not null then
      ages := extract(year from ref)::int - extract(year from pl.birth_date)::int;          -- the age they turn this year
      if c.min_age is not null and ages < c.min_age then return format('%s turns %s in %s; this category is for ages %s and up.', pl.full_name, ages, extract(year from ref), c.min_age); end if;
      if c.max_age is not null and ages > c.max_age then return format('%s turns %s in %s; this category is for ages %s and under (born %s or later).', pl.full_name, ages, extract(year from ref), c.max_age, extract(year from ref)::int - c.max_age); end if;
    end if;
    if c.gender <> 'open' and pl.gender is null then return format('%s: choose male or female.', pl.full_name); end if;
    if pl.gender = 'male' then males := males + 1; elsif pl.gender = 'female' then females := females + 1; end if;
  end loop;
  if c.gender = 'men' and females > 0 then return 'This category is for men only.'; end if;
  if c.gender = 'women' and males > 0 then return 'This category is for women only.'; end if;
  if c.gender = 'mixed' and (males <> 1 or females <> 1) then return 'A mixed pair is one man and one woman.'; end if;
  if p2.full_name is not null and lower(btrim(p1.full_name)) = lower(btrim(p2.full_name)) and p1.birth_date is not distinct from p2.birth_date then
    return 'The two players are the same person.';
  end if;
  return null;
end $$;
