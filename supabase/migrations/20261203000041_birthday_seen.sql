-- The birthday a carer has seen celebrated in the app (the date of that birthday), so a missed one
-- can show as "Happy Belated Bday" the next time they open the app, once only.
alter table app.users add column if not exists bday_seen_on date;

-- At switch-on, every birthday already past counts as celebrated, so old ones don't pop up.
with t as (select (now() at time zone 'Australia/Melbourne')::date as today),
b as (
  select u.id, t.today, (u.date_of_birth at time zone 'Australia/Melbourne')::date as dob
    from app.users u, t where u.date_of_birth is not null),
o as (
  select id, today,
         make_date(extract(year from today)::int, extract(month from dob)::int,
                   least(extract(day from dob)::int, extract(day from (make_date(extract(year from today)::int, extract(month from dob)::int, 1) + interval '1 month - 1 day'))::int)) as this_year,
         make_date(extract(year from today)::int - 1, extract(month from dob)::int,
                   least(extract(day from dob)::int, extract(day from (make_date(extract(year from today)::int - 1, extract(month from dob)::int, 1) + interval '1 month - 1 day'))::int)) as last_year
    from b)
update app.users u set bday_seen_on = case when o.this_year < o.today then o.this_year else o.last_year end
  from o where o.id = u.id and u.bday_seen_on is null;
