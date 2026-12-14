drop function public.transition_task_status(uuid, text, text);
drop function public.bulk_move_tasks(uuid[], text, text);

create function public.transition_task_status(
  p_task_id uuid,
  p_status text,
  p_expected_status text default null,
  p_organization_id uuid default null
) returns public.tasks
language plpgsql set search_path = '' as $$
declare
  target public.tasks;
begin
  select * into target from public.tasks
  where id = p_task_id and organization_id = coalesce(p_organization_id, organization_id);
  if not found then raise sqlstate 'PT404' using message = 'Task not found'; end if;
  if not private.has_role(target.organization_id, array['owner', 'member']) then
    raise insufficient_privilege using message = 'Task changes require a member or owner';
  end if;
  select * into target from public.tasks where id = p_task_id for update;
  if not found then raise sqlstate 'PT404' using message = 'Task not found'; end if;
  if p_expected_status is not null and target.status <> p_expected_status then
    raise sqlstate 'PT409' using message = 'Task status changed; reload before retrying';
  end if;
  if target.status = p_status then
    raise sqlstate 'PT409' using message = 'Task already has the requested status';
  end if;
  update public.tasks set status = p_status where id = p_task_id returning * into target;
  return target;
end
$$;

create function public.bulk_move_tasks(
  p_task_ids uuid[],
  p_from_status text,
  p_to_status text,
  p_organization_id uuid default null
) returns setof public.tasks
language plpgsql set search_path = '' as $$
declare
  locked_count integer;
begin
  if p_task_ids is null or cardinality(p_task_ids) not between 1 and 100
    or array_ndims(p_task_ids) <> 1
    or array_position(p_task_ids, null) is not null
    or (select count(distinct id) from unnest(p_task_ids) id) <> cardinality(p_task_ids) then
    raise invalid_parameter_value using message = 'Select between 1 and 100 distinct task IDs';
  end if;
  if p_from_status is null or p_to_status is null
    or p_from_status not in ('backlog', 'todo', 'in_progress', 'review', 'done')
    or p_to_status not in ('backlog', 'todo', 'in_progress', 'review', 'done')
    or p_from_status = p_to_status then
    raise invalid_parameter_value using message = 'Supply distinct valid source and destination statuses';
  end if;
  if exists (select 1 from public.tasks where id = any(p_task_ids) and not private.has_role(organization_id, array['owner', 'member'])) then
    raise insufficient_privilege using message = 'Task changes require a member or owner';
  end if;
  perform 1 from public.tasks
  where id = any(p_task_ids) and organization_id = coalesce(p_organization_id, organization_id)
  order by id for update;
  get diagnostics locked_count = row_count;
  if locked_count <> cardinality(p_task_ids) then
    raise sqlstate 'PT404' using message = 'One or more tasks were not found';
  end if;
  if exists (select 1 from public.tasks where id = any(p_task_ids) and status <> p_from_status) then
    raise sqlstate 'PT409' using message = 'Task status changed; reload before retrying';
  end if;
  return query update public.tasks set status = p_to_status where id = any(p_task_ids) returning *;
end
$$;

grant execute on function public.transition_task_status(uuid, text, text, uuid), public.bulk_move_tasks(uuid[], text, text, uuid) to authenticated;
