-- Klarra's repeating-shift run asks whether a carer (by Bubble id, or app id for carers made in the new app)
-- is away on a day; if so it makes that week's shift with no carer.
create or replace function public.carer_is_away(carer_ext text, on_day date)
returns boolean
language sql
stable
security definer
set search_path = app, public
as $$
  select exists (
    select 1 from app.carer_away a join app.users u on u.id = a.carer
     where coalesce(u.bubble_id, u.id::text) = carer_ext and on_day between a.from_day and a.to_day
  );
$$;

revoke all on function public.carer_is_away(text, date) from public, anon, authenticated;
grant execute on function public.carer_is_away(text, date) to service_role;
