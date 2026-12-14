create function private.guard_invitation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = old.status then return new; end if;
  if old.status <> 'pending' or new.status = 'pending' then
    raise sqlstate '23514' using message = 'Only pending invitations can change status';
  end if;
  if new.status = 'accepted' and (new.accepted_by is distinct from private.user_id() or new.accepted_at is null) then
    raise sqlstate '23514' using message = 'Accept invitations through accept_invitation';
  end if;
  if new.status = 'expired' and new.expires_at > now() then
    raise sqlstate '23514' using message = 'Invitation has not expired';
  end if;
  return new;
end
$$;
create trigger invitations_guard before update on public.invitations for each row execute function private.guard_invitation();

create function public.accept_invitation(p_token text) returns public.invitations
language plpgsql security definer set search_path = '' as $$
declare
  invitation public.invitations;
  caller_id uuid := private.user_id();
  caller_email text;
begin
  if caller_id is null then
    raise insufficient_privilege using message = 'Authentication required';
  end if;
  select * into invitation from public.invitations i
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') for update;
  if not found then
    raise sqlstate 'PT404' using message = 'Invitation not found';
  end if;
  select lower(email) into caller_email from auth.users where id = caller_id and email_confirmed_at is not null;
  if caller_email is null or caller_email <> invitation.email then
    raise insufficient_privilege using message = 'Invitation requires the matching confirmed email';
  end if;
  if invitation.status <> 'pending' then
    raise sqlstate 'PT409' using message = 'Invitation is no longer pending';
  end if;
  if invitation.expires_at <= now() then
    update public.invitations set status = 'expired' where id = invitation.id returning * into invitation;
    return invitation;
  end if;
  perform 1 from public.organizations where id = invitation.organization_id for update;
  if not exists (select 1 from public.memberships where organization_id = invitation.organization_id and user_id = caller_id) then
    insert into public.memberships (organization_id, user_id, role)
    values (invitation.organization_id, caller_id, invitation.role);
  end if;
  update public.invitations set status = 'accepted', accepted_by = caller_id, accepted_at = now()
  where id = invitation.id returning * into invitation;
  return invitation;
end
$$;

create function public.transition_task_status(p_task_id uuid, p_status text, p_expected_status text default null)
returns public.tasks
language plpgsql set search_path = '' as $$
declare
  target public.tasks;
begin
  select * into target from public.tasks where id = p_task_id;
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

create function public.bulk_move_tasks(p_task_ids uuid[], p_from_status text, p_to_status text)
returns setof public.tasks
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
  perform 1 from public.tasks where id = any(p_task_ids) order by id for update;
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

create function public.usage_aggregates(p_organization_id uuid, p_from date, p_to date)
returns table (day date, status text, task_count bigint)
language plpgsql stable set search_path = '' as $$
begin
  if not private.has_role(p_organization_id) then
    raise insufficient_privilege using message = 'Organization membership required';
  end if;
  if p_from is null or p_to is null or p_to - p_from not between 0 and 365 then
    raise invalid_parameter_value using message = 'Choose an inclusive date range of at most 366 days';
  end if;
  return query
  select (t.created_at at time zone 'UTC')::date, t.status, count(*)
  from public.tasks t
  where t.organization_id = p_organization_id
    and t.created_at >= (p_from::timestamp at time zone 'UTC')
    and t.created_at < ((p_to + 1)::timestamp at time zone 'UTC')
  group by (t.created_at at time zone 'UTC')::date, t.status
  order by (t.created_at at time zone 'UTC')::date, t.status;
end
$$;

grant execute on function public.accept_invitation(text), public.transition_task_status(uuid, text, text), public.bulk_move_tasks(uuid[], text, text), public.usage_aggregates(uuid, date, date) to authenticated;
