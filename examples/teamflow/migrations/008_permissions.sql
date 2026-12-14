create function public.my_permissions(p_organization_id uuid default null)
returns table (
  organization_id uuid,
  role text,
  resource text,
  can_create boolean,
  can_update boolean,
  can_delete boolean
)
language sql stable set search_path = '' as $$
  select m.organization_id, m.role, matrix.resource,
    m.role = any(matrix.creators), m.role = any(matrix.updaters), m.role = any(matrix.deleters)
  from public.memberships m
  cross join (values
    ('activity_log', '{}'::text[], '{}'::text[], '{}'::text[]),
    ('comments', '{owner,member}', '{owner,member}', '{owner,member}'),
    ('invitations', '{owner}', '{owner}', '{owner}'),
    ('labels', '{owner}', '{owner}', '{owner}'),
    ('memberships', '{owner}', '{owner}', '{owner}'),
    ('monthly_usage', '{}', '{}', '{}'),
    ('organizations', '{}', '{owner}', '{}'),
    ('profiles', '{}', '{owner,member}', '{}'),
    ('projects', '{owner}', '{owner}', '{owner}'),
    ('subscriptions', '{}', '{owner}', '{}'),
    ('task_labels', '{owner,member}', '{}', '{owner,member}'),
    ('tasks', '{owner,member}', '{owner,member}', '{owner,member}')
  ) as matrix(resource, creators, updaters, deleters)
  where m.user_id = private.user_id()
    and m.organization_id = coalesce(p_organization_id, m.organization_id)
  order by m.organization_id, matrix.resource
$$;

grant execute on function public.my_permissions(uuid) to authenticated;
