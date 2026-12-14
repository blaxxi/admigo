begin;
set local role service_role;
insert into public.tasks (id, organization_id, project_id, title, status, created_at, updated_at, completed_at)
select ('80000000-0000-4000-8000-' || lpad((d * 5 + s)::text, 12, '0'))::uuid,
  '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001',
  'Review daily status reporting', (array['backlog', 'todo', 'in_progress', 'review', 'done'])[s],
  timestamptz '2020-01-01T23:59:59Z' + d * interval '1 day',
  timestamptz '2020-01-01T23:59:59Z' + d * interval '1 day',
  case when s = 5 then timestamptz '2020-01-01T23:59:59Z' + d * interval '1 day' end
from generate_series(0, 365) d cross join generate_series(1, 5) s;
update auth.users set email_confirmed_at = null where id = '20000000-0000-4000-8000-000000000024';
commit;
