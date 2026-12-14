create function public.organization_usage(p_month date default null)
returns table (
  organization_id uuid,
  name text,
  slug text,
  role text,
  plan text,
  seats integer,
  members bigint,
  month date,
  tasks_created bigint,
  comments_created bigint,
  transitions bigint
)
language sql stable set search_path = '' as $$
  with period as (
    select date_trunc('month', coalesce(p_month, (now() at time zone 'UTC')::date))::date as month
  )
  select o.id, o.name, o.slug, m.role, s.plan, s.seats,
    (select count(*) from public.memberships peer where peer.organization_id = o.id),
    period.month,
    coalesce(u.tasks_created, 0), coalesce(u.comments_created, 0), coalesce(u.transitions, 0)
  from public.memberships m
  join public.organizations o on o.id = m.organization_id
  cross join period
  left join public.subscriptions s on s.organization_id = o.id
  left join public.monthly_usage u on u.organization_id = o.id and u.month = period.month
  where m.user_id = private.user_id()
  order by o.name
$$;

grant execute on function public.organization_usage(date) to authenticated;
