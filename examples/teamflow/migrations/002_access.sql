create function private.has_role(org_id uuid, roles text[] default array['owner', 'member', 'viewer']) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships
    where organization_id = org_id and user_id = private.user_id() and role = any(roles)
  )
$$;

create function private.shares_organization(target_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships caller
    join public.memberships target using (organization_id)
    where caller.user_id = private.user_id() and target.user_id = target_id
  )
$$;

create function private.can_edit_profile() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships where user_id = private.user_id() and role in ('owner', 'member'))
$$;

grant usage on schema public, private to authenticated, service_role;
grant execute on function private.user_id(), private.has_role(uuid, text[]), private.shares_organization(uuid), private.can_edit_profile(), private.valid_socials(jsonb) to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public, private to service_role;
grant select on all tables in schema public to authenticated;
grant update (name, slug) on public.organizations to authenticated;
grant update (name, avatar_url, locale, timezone, phones, socials) on public.profiles to authenticated;
grant insert (organization_id, user_id, role), update (role), delete on public.memberships to authenticated;
grant insert (organization_id, email, role, token_hash, expires_at), update (status), delete on public.invitations to authenticated;
grant insert (organization_id, name, description, status, lead_id, starts_on, ends_on), update (name, description, status, lead_id, starts_on, ends_on), delete on public.projects to authenticated;
grant insert (organization_id, project_id, title, description, status, priority, assignee_id, due_on, estimate), update (project_id, title, description, status, priority, assignee_id, due_on, estimate), delete on public.tasks to authenticated;
grant insert (organization_id, name, color), update (name, color), delete on public.labels to authenticated;
grant insert, delete on public.task_labels to authenticated;
grant insert (organization_id, task_id, author_id, body), update (body), delete on public.comments to authenticated;
grant update (plan, seats) on public.subscriptions to authenticated;

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.labels enable row level security;
alter table public.task_labels enable row level security;
alter table public.comments enable row level security;
alter table public.activity_log enable row level security;
alter table public.subscriptions enable row level security;
alter table public.monthly_usage enable row level security;

create policy organizations_read on public.organizations for select to authenticated using (private.has_role(id));
create policy organizations_write on public.organizations for update to authenticated using (private.has_role(id, array['owner'])) with check (private.has_role(id, array['owner']));
create policy profiles_read on public.profiles for select to authenticated using (private.shares_organization(id));
create policy profiles_write on public.profiles for update to authenticated using (id = private.user_id() and private.can_edit_profile()) with check (id = private.user_id() and private.can_edit_profile());
create policy memberships_read on public.memberships for select to authenticated using (private.has_role(organization_id));
create policy memberships_write on public.memberships for all to authenticated using (private.has_role(organization_id, array['owner'])) with check (private.has_role(organization_id, array['owner']));
create policy invitations_read on public.invitations for select to authenticated using (private.has_role(organization_id));
create policy invitations_write on public.invitations for all to authenticated using (private.has_role(organization_id, array['owner'])) with check (private.has_role(organization_id, array['owner']));
create policy projects_read on public.projects for select to authenticated using (private.has_role(organization_id));
create policy projects_write on public.projects for all to authenticated using (private.has_role(organization_id, array['owner'])) with check (private.has_role(organization_id, array['owner']));
create policy tasks_read on public.tasks for select to authenticated using (private.has_role(organization_id));
create policy tasks_write on public.tasks for all to authenticated using (private.has_role(organization_id, array['owner', 'member'])) with check (private.has_role(organization_id, array['owner', 'member']));
create policy labels_read on public.labels for select to authenticated using (private.has_role(organization_id));
create policy labels_write on public.labels for all to authenticated using (private.has_role(organization_id, array['owner'])) with check (private.has_role(organization_id, array['owner']));
create policy task_labels_read on public.task_labels for select to authenticated using (private.has_role(organization_id));
create policy task_labels_write on public.task_labels for all to authenticated using (private.has_role(organization_id, array['owner', 'member'])) with check (private.has_role(organization_id, array['owner', 'member']));
create policy comments_read on public.comments for select to authenticated using (private.has_role(organization_id));
create policy comments_insert on public.comments for insert to authenticated with check (private.has_role(organization_id, array['owner', 'member']) and author_id = private.user_id());
create policy comments_update on public.comments for update to authenticated using (private.has_role(organization_id, array['owner']) or (private.has_role(organization_id, array['member']) and author_id = private.user_id())) with check (private.has_role(organization_id, array['owner']) or (private.has_role(organization_id, array['member']) and author_id = private.user_id()));
create policy comments_delete on public.comments for delete to authenticated using (private.has_role(organization_id, array['owner']) or (private.has_role(organization_id, array['member']) and author_id = private.user_id()));
create policy activity_log_read on public.activity_log for select to authenticated using (private.has_role(organization_id));
create policy subscriptions_read on public.subscriptions for select to authenticated using (private.has_role(organization_id));
create policy subscriptions_write on public.subscriptions for update to authenticated using (private.has_role(organization_id, array['owner'])) with check (private.has_role(organization_id, array['owner']));
create policy monthly_usage_read on public.monthly_usage for select to authenticated using (private.has_role(organization_id));

create function private.guard_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  org_id uuid := coalesce(new.organization_id, old.organization_id);
  seat_limit integer;
begin
  if current_setting('role') = 'service_role' then return coalesce(new, old); end if;
  perform 1 from public.organizations where id = org_id for update;
  if tg_op in ('DELETE', 'UPDATE') and old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if not exists (select 1 from public.memberships where organization_id = org_id and role = 'owner' and user_id <> old.user_id) then
      raise sqlstate '23514' using message = 'An organization must retain an owner';
    end if;
  end if;
  if tg_op = 'INSERT' then
    select seats into seat_limit from public.subscriptions where organization_id = org_id;
    if seat_limit is null or (select count(*) from public.memberships where organization_id = org_id) >= seat_limit then
      raise sqlstate '23514' using message = 'No subscription seats available';
    end if;
  end if;
  return coalesce(new, old);
end
$$;
create trigger memberships_guard before insert or update or delete on public.memberships for each row execute function private.guard_membership();

create function private.guard_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.organizations where id = new.organization_id for update;
  if new.seats < (select count(*) from public.memberships where organization_id = new.organization_id) then
    raise sqlstate '23514' using message = 'Seats cannot be below current membership';
  end if;
  return new;
end
$$;
create trigger subscriptions_guard before update on public.subscriptions for each row execute function private.guard_subscription();

create function private.guard_task() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('role') = 'service_role' then return new; end if;
  if tg_op = 'INSERT' and new.status <> 'backlog' then
    raise sqlstate '23514' using message = 'New tasks must start in backlog';
  end if;
  if tg_op = 'UPDATE' and old.status <> new.status then
    if not (case old.status
      when 'backlog' then new.status in ('todo')
      when 'todo' then new.status in ('backlog', 'in_progress')
      when 'in_progress' then new.status in ('todo', 'review')
      when 'review' then new.status in ('in_progress', 'done')
      when 'done' then new.status in ('todo')
      else false end) then
      raise sqlstate '23514' using message = 'Invalid task status transition';
    end if;
  end if;
  new.updated_at := now();
  return new;
end
$$;
create trigger tasks_guard before insert or update on public.tasks for each row execute function private.guard_task();

create function private.touch_comment() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;
create trigger comments_timestamp before update on public.comments for each row execute function private.touch_comment();

create function private.record_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  record jsonb := to_jsonb(coalesce(new, old));
  org_id uuid := (record ->> 'organization_id')::uuid;
  event text := tg_table_name || '.' || lower(tg_op);
  details jsonb := jsonb_build_object('id', coalesce(record -> 'id', record -> 'user_id'));
  moved boolean := false;
begin
  if current_setting('role') = 'service_role' then return coalesce(new, old); end if;
  if tg_table_name = 'tasks' and tg_op = 'UPDATE' then
    moved := new.status <> old.status;
    if moved then
      event := 'task.status_changed';
      details := jsonb_build_object('task_id', new.id, 'from', old.status, 'to', new.status);
    end if;
  end if;
  insert into public.activity_log (organization_id, actor_id, action, payload)
  values (org_id, private.user_id(), event, details);
  if (tg_op = 'INSERT' and tg_table_name in ('tasks', 'comments')) or moved then
    insert into public.monthly_usage (organization_id, month, tasks_created, comments_created, transitions)
    values (org_id, date_trunc('month', now() at time zone 'UTC')::date,
      (tg_table_name = 'tasks' and tg_op = 'INSERT')::integer,
      (tg_table_name = 'comments' and tg_op = 'INSERT')::integer, moved::integer)
    on conflict (organization_id, month) do update set
      tasks_created = public.monthly_usage.tasks_created + excluded.tasks_created,
      comments_created = public.monthly_usage.comments_created + excluded.comments_created,
      transitions = public.monthly_usage.transitions + excluded.transitions;
  end if;
  return coalesce(new, old);
end
$$;
create trigger tasks_activity after insert or update or delete on public.tasks for each row execute function private.record_activity();
create trigger comments_activity after insert or update or delete on public.comments for each row execute function private.record_activity();
create trigger projects_activity after insert or update or delete on public.projects for each row execute function private.record_activity();
create trigger memberships_activity after insert or update or delete on public.memberships for each row execute function private.record_activity();
create trigger invitations_activity after insert or update or delete on public.invitations for each row execute function private.record_activity();
create trigger subscriptions_activity after update on public.subscriptions for each row execute function private.record_activity();
