alter table public.tasks add column completed_at timestamptz;

set local role service_role;
update public.tasks t set completed_at = coalesce((
  select max(a.created_at) from public.activity_log a
  where a.organization_id = t.organization_id and a.action = 'task.status_changed'
    and a.payload ->> 'task_id' = t.id::text and a.payload ->> 'to' = 'done'
), t.updated_at)
where t.status = 'done';
reset role;

alter table public.tasks add constraint tasks_completed_at_check
  check ((status = 'done') = (completed_at is not null));
create index tasks_organization_completed_idx on public.tasks(organization_id, completed_at)
  where completed_at is not null;

create or replace function private.guard_task() returns trigger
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
  new.completed_at := case
    when new.status <> 'done' then null
    when tg_op = 'UPDATE' and old.status = 'done' then old.completed_at
    else now() end;
  new.updated_at := now();
  return new;
end
$$;
