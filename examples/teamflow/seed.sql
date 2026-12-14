begin;
set local client_min_messages = warning;
set local role service_role;
truncate public.organizations, auth.users cascade;
select setval('public.activity_log_id_seq', 1, false);

create function pg_temp.seed_id(prefix integer, number integer) returns uuid
language sql immutable as $$
  select (prefix::text || '0000000-0000-4000-8000-' || lpad(number::text, 12, '0'))::uuid
$$;

create function pg_temp.seed_digits(salt text, count integer) returns text
language sql immutable as $$
  select string_agg((get_byte(decode(md5(salt || ':' || position), 'hex'), 0) % 10)::text, '' order by position)
  from generate_series(1, count) position
$$;

create function pg_temp.seed_phone(org integer, salt text, n integer) returns text
language sql immutable as $$
  select case org
    when 2 then '+3519' || (array['1', '2', '3', '6'])[1 + get_byte(decode(md5(salt), 'hex'), 1) % 4]
      || pg_temp.seed_digits(salt, 7)
    when 3 then '+447700900' || lpad(((n * 137 + 29) % 1000)::text, 3, '0')
    when 4 then '+49' || (array['151', '160', '170', '176'])[1 + get_byte(decode(md5(salt), 'hex'), 1) % 4]
      || pg_temp.seed_digits(salt, 8)
    else '+1' || (array['202', '312', '415', '512', '617', '646', '720', '206'])[1 + get_byte(decode(md5(salt), 'hex'), 1) % 8]
      || (array['2', '3', '4', '6', '7', '8', '9'])[1 + get_byte(decode(md5(salt), 'hex'), 4) % 7]
      || pg_temp.seed_digits(salt, 6)
  end
$$;

create function pg_temp.seed_days(salt text, low integer, high integer) returns integer
language sql immutable as $$
  select low + (get_byte(decode(md5(salt), 'hex'), 2) * 256 + get_byte(decode(md5(salt), 'hex'), 3)) % (high - low + 1)
$$;

create temporary table seed_organizations (number integer, name text, slug text, domain text, founded timestamptz);
insert into seed_organizations values
  (1, 'Northstar Design', 'northstar-design', 'northstar', '2026-02-16T18:20:00Z'),
  (2, 'Harbor Logistics', 'harbor-logistics', 'harbor', '2026-04-09T08:45:00Z'),
  (3, 'Juniper Health', 'juniper-health', 'juniper', '2026-05-21T15:10:00Z'),
  (4, 'Fieldwork Energy', 'fieldwork-energy', 'fieldwork', '2026-06-30T10:35:00Z'),
  (5, 'Cedar Learning', 'cedar-learning', 'cedar', '2026-07-27T15:50:00Z');

create temporary table seed_people as
select ordinality::integer as number, people.name,
  lower(replace(people.name, ' ', '.')) || '@' || domain || '.test' as email,
  seed_organizations.number as org_number,
  case when (ordinality::integer - 1) % 12 = 0 then founded
    else date_trunc('day', founded)
      + pg_temp.seed_days('joined:' || people.name, 1, (date '2026-09-20' - founded::date) - 1) * interval '1 day'
      + ((array[13, 8, 8, 7, 14])[seed_organizations.number]
        + pg_temp.seed_days('hour:' || people.name, 0, 8)) * interval '1 hour'
      + pg_temp.seed_days('minute:' || people.name, 0, 59) * interval '1 minute' end as joined
from unnest(array[
  'Maya Chen', 'Leo Martins', 'Amara Okafor', 'Noah Patel', 'Elena Rossi', 'Samir Khan',
  'Clara Silva', 'Owen Brooks', 'Nina Park', 'Rafael Costa', 'Zoe Morgan', 'Ben Carter',
  'Sofia Reyes', 'Liam Walsh', 'Aisha Bello', 'Lucas Meyer', 'Yuki Tanaka', 'Daniel Kim',
  'Ines Duarte', 'Ethan Cole', 'Fatima Ali', 'Hugo Santos', 'Mila Novak', 'Arjun Rao',
  'Olivia Grant', 'Mateo Cruz', 'Priya Shah', 'Felix Weber', 'Sara Hassan', 'Theo Evans',
  'Ana Ribeiro', 'Max Fischer', 'Chloe Martin', 'Omar Farouk', 'Eva Jensen', 'Isaac Reed',
  'Isabel Torres', 'Jack Wilson', 'Layla Ahmed', 'Adrian Popov', 'Hana Sato', 'David Lee',
  'Beatriz Lima', 'Henry Scott', 'Leila Nasser', 'Tiago Sousa', 'Freya Olsen', 'Rohan Mehta',
  'Lucia Moreno', 'James Murphy', 'Nadia Ibrahim', 'Julian Schmidt', 'Mei Wong', 'Alex Brown',
  'Carolina Alves', 'Finn Hughes', 'Salma Said', 'Pedro Rocha', 'Elsa Berg', 'Vikram Singh'
]) with ordinality as people(name, ordinality)
join seed_organizations on seed_organizations.number = (ordinality::integer - 1) / 12 + 1;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', pg_temp.seed_id(2, number), 'authenticated', 'authenticated', email,
  extensions.crypt('teamflow-local-password', '$2a$10$abcdefghijklmnopqrstuu'), joined,
  '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('name', name), joined, joined
from seed_people;

insert into auth.identities (id, provider_id, user_id, identity_data, provider, created_at, updated_at)
select id, id::text, id, jsonb_build_object('sub', id, 'email', email, 'email_verified', true), 'email', created_at, updated_at
from auth.users;

insert into public.organizations (id, name, slug, created_at)
select pg_temp.seed_id(1, number), name, slug, founded
from seed_organizations;

insert into public.profiles (id, name, avatar_url, locale, timezone, phones, socials, created_at)
select pg_temp.seed_id(2, number), name, null,
  (array['en-US', 'pt-PT', 'en-GB', 'de-DE', 'en-US'])[org_number],
  (array['America/New_York', 'Europe/Lisbon', 'Europe/London', 'Europe/Berlin', 'America/Chicago'])[org_number],
  array_remove(array[
    pg_temp.seed_phone(org_number, 'mobile:' || name, number),
    case when number % 4 = 0 then pg_temp.seed_phone(org_number, 'work:' || name, number + 50) end
  ], null),
  (select coalesce(jsonb_agg(jsonb_build_object('network', network, 'url', url) order by position), '[]'::jsonb)
   from (values
     (1, 'linkedin', 'https://www.linkedin.com/in/' || replace(lower(name), ' ', '-'), number % 5 <> 0),
     (2, 'github', 'https://github.com/' || replace(lower(name), ' ', ''), number % 3 = 0),
     (3, 'x', 'https://x.com/' || replace(lower(name), ' ', '_'), number % 4 = 1)
   ) socials(position, network, url, kept)
   where kept),
  joined
from seed_people;

insert into public.subscriptions (organization_id, plan, seats, created_at)
select pg_temp.seed_id(1, number), (array['team', 'business', 'team', 'business', 'free'])[number],
  (array[20, 30, 20, 30, 15])[number], founded
from seed_organizations;

insert into public.memberships (organization_id, user_id, role, created_at)
select pg_temp.seed_id(1, org_number), pg_temp.seed_id(2, number),
  case (number - 1) % 12 when 0 then 'owner' when 2 then 'viewer' when 11 then 'viewer' else 'member' end,
  joined + pg_temp.seed_days('accepted:' || name, 0, 40) * interval '1 second' from seed_people;

insert into public.memberships (organization_id, user_id, role, created_at) values
  (pg_temp.seed_id(1, 3), pg_temp.seed_id(2, 49), 'member', '2026-09-12T10:30:00Z'),
  (pg_temp.seed_id(1, 4), pg_temp.seed_id(2, 49), 'viewer', '2026-10-03T14:15:00Z');

insert into public.projects (id, organization_id, name, description, status, lead_id, starts_on, ends_on, created_at)
select pg_temp.seed_id(3, (o.number - 1) * 8 + p.number), pg_temp.seed_id(1, o.number),
  (array['Customer onboarding', 'Operations dashboard', 'Partner portal', 'Mobile field kit', 'Billing improvements', 'Reporting refresh', 'Accessibility review', 'Quarterly launch'])[p.number],
  (array[
    'Help new customers reach their first successful workflow.',
    'Give operations a dependable view of work and exceptions.',
    'Bring partner requests, approvals and documents into one place.',
    'Support field teams working with intermittent connectivity.',
    'Make invoices, seat changes and renewals easier to understand.',
    'Replace manual weekly exports with consistent reporting.',
    'Resolve keyboard navigation, contrast and screen reader gaps.',
    'Coordinate launch readiness across product, support and marketing.'
  ])[p.number],
  (array['active', 'active', 'planned', 'paused', 'active', 'done', 'planned', 'active'])[p.number],
  pg_temp.seed_id(2, (o.number - 1) * 12 + 1 + (p.number % 2)),
  w.starts_on, w.starts_on + w.length, '2026-09-15T09:00:00Z'
from seed_organizations o cross join generate_series(1, 8) p(number)
cross join lateral (
  select case (array['active', 'active', 'planned', 'paused', 'active', 'done', 'planned', 'active'])[p.number]
      when 'done' then date '2026-06-15' + pg_temp.seed_days('start:' || o.number || ':' || p.number, 0, 45)
      when 'planned' then date '2026-11-23' + pg_temp.seed_days('start:' || o.number || ':' || p.number, 0, 40)
      else date '2026-08-10' + pg_temp.seed_days('start:' || o.number || ':' || p.number, 0, 70)
    end as starts_on,
    case (array['active', 'active', 'planned', 'paused', 'active', 'done', 'planned', 'active'])[p.number]
      when 'done' then pg_temp.seed_days('length:' || o.number || ':' || p.number, 45, 100)
      else pg_temp.seed_days('length:' || o.number || ':' || p.number, 60, 150)
    end as length
) w;

update public.projects set
  name = (array[
    'Patient intake redesign', 'Clinic scheduling', 'Lab results portal', 'Compliance audit prep',
    'Telehealth visits', 'Claims billing', 'Nurse mobile app', 'Winter release',
    'Grid sensor rollout', 'Field crew app', 'Outage reporting', 'Safety inspections',
    'Asset registry', 'Billing migration', 'Load forecasting', 'Storm readiness',
    'Course builder', 'Student onboarding', 'Gradebook sync', 'Live classes',
    'Parent portal', 'Accessibility review', 'Content library', 'Spring term launch'
  ])[right(id::text, 12)::integer - 16],
  description = (array[
    'Shorten check-in and collect insurance details before the visit.',
    'Let front desks book, move and confirm appointments across clinics.',
    'Publish lab results to patients with clinician notes attached.',
    'Collect evidence and close findings before the annual audit.',
    'Run video visits with waiting rooms and visit summaries.',
    'Submit claims, track denials and reconcile payments.',
    'Give nurses rounds, tasks and handoffs on a phone.',
    'Coordinate the winter release across clinics, support and training.',
    'Install and monitor sensors on the northern feeder lines.',
    'Work orders, photos and sign-off for crews in low coverage.',
    'Let customers report outages and see restoration estimates.',
    'Schedule inspections and track corrective actions.',
    'Keep one record of transformers, poles and meters.',
    'Move legacy billing accounts to the new platform.',
    'Forecast daily load per substation from weather and history.',
    'Prepare crews, spares and messaging before storm season.',
    'Let teachers assemble courses from lessons, quizzes and files.',
    'Welcome new students and get them into their first class.',
    'Sync grades with the district systems every night.',
    'Host live classes with attendance and recordings.',
    'Show parents progress, attendance and messages in one place.',
    'Fix keyboard, contrast and screen reader gaps before the audit.',
    'Organize shared lessons with tags, search and versions.',
    'Ready courses, rosters and support for the spring term.'
  ])[right(id::text, 12)::integer - 16],
  created_at = timestamptz '2026-08-04T10:00:00Z' + ((right(id::text, 12)::integer - 17) % 8) * interval '3 hours'
    + ((right(id::text, 12)::integer * 5) % 7) * interval '1 hour'
where right(id::text, 12)::integer > 16;

insert into public.labels (id, organization_id, name, color)
select pg_temp.seed_id(5, (o.number - 1) * 6 + l.number), pg_temp.seed_id(1, o.number),
  (array['Customer request', 'Reliability', 'Design', 'Accessibility', 'Documentation', 'Release'])[l.number],
  (array['#2563eb', '#dc2626', '#9333ea', '#059669', '#d97706', '#475569'])[l.number]
from seed_organizations o cross join generate_series(1, 6) l(number);

insert into public.tasks (id, organization_id, project_id, title, description, status, priority, assignee_id, due_on, estimate, created_by, created_at, updated_at, completed_at)
select pg_temp.seed_id(4, n), pg_temp.seed_id(1, (n - 1) / 600 + 1), pg_temp.seed_id(3, (n - 1) / 75 + 1),
  (array['Review', 'Implement', 'Validate', 'Document', 'Release'])[(n - 1) % 5 + 1] || ' ' ||
  (array['account setup', 'workspace navigation', 'email notifications', 'export permissions', 'search filters',
    'invoice history', 'project templates', 'team settings', 'mobile layouts', 'error recovery',
    'audit records', 'loading states', 'date formatting', 'keyboard shortcuts', 'support handoff'])[((n - 1) % 75) / 5 + 1],
  'Confirm expected behavior with the project lead, cover empty and error states, and attach the review notes before completion.',
  (array['backlog', 'todo', 'in_progress', 'review', 'done'])[(n - 1) % 5 + 1],
  (array['low', 'medium', 'medium', 'high', 'urgent'])[(n - 1) % 5 + 1],
  pg_temp.seed_id(2, ((n - 1) / 600) * 12 + (n - 1) % 12 + 1),
  date '2026-11-01' + (n % 45), (array[1, 2, 3, 5, 8])[n % 5 + 1],
  pg_temp.seed_id(2, ((n - 1) / 600) * 12 + 1),
  timestamptz '2026-10-01T09:00:00Z' + ((n - 1) % 60) * interval '1 day',
  timestamptz '2026-10-01T09:00:00Z' + ((n - 1) % 60) * interval '1 day',
  case when n % 5 = 0 then timestamptz '2026-10-01T09:00:00Z' + ((n - 1) % 60) * interval '1 day' end
from generate_series(1, 3000) n;

create function pg_temp.seed_unit(salt text) returns double precision
language sql immutable as $$
  select ('x' || substr(md5(salt), 1, 8))::bit(32)::bigint / 4294967296.0
$$;

create function pg_temp.seed_pick(weights double precision[], unit double precision) returns integer
language sql immutable as $$
  select coalesce(min(i), cardinality(weights))::integer
  from (select i, sum(w) over (order by i) / sum(w) over () as edge from unnest(weights) with ordinality x(w, i)) c
  where edge > unit
$$;

create function pg_temp.seed_work(moment timestamptz, org integer, salt text) returns timestamptz
language plpgsql immutable as $$
declare
  shift interval := (array[0, 0, 0, 1, -6])[org] * interval '1 hour';
  local timestamp := (moment at time zone 'UTC') + shift;
  late double precision := pg_temp.seed_unit('late:' || salt);
  weekend double precision := pg_temp.seed_unit('weekend:' || salt);
begin
  if extract(hour from local) < 8 then
    local := date_trunc('day', local) + interval '8 hours' + floor(late * 110) * interval '1 minute';
  elsif extract(hour from local) >= 19 and late > 0.1 then
    local := date_trunc('day', local) + interval '1 day 8 hours' + floor(late * 110) * interval '1 minute';
  end if;
  if extract(isodow from local) = 6 and weekend > 0.26 then
    local := local + (2 + floor(3 * pg_temp.seed_unit('spread:' || salt))) * interval '1 day';
  elsif extract(isodow from local) = 7 and weekend > 0.2 then
    local := local + (1 + floor(3 * pg_temp.seed_unit('spread:' || salt))) * interval '1 day';
  end if;
  return (local - shift) at time zone 'UTC';
end
$$;

create function pg_temp.seed_member(org integer, moment timestamptz, salt text) returns uuid
language sql stable as $$
  select pool[1 + floor(power(pg_temp.seed_unit(salt), 1.6) * cardinality(pool))::integer]
  from (
    select array_agg(user_id order by md5(user_id::text || org)) as pool
    from public.memberships
    where organization_id = pg_temp.seed_id(1, org) and role in ('owner', 'member') and created_at <= moment
  ) eligible
$$;

create function pg_temp.seed_history(org integer, task integer, created timestamptz, priority text,
  estimate numeric, storm boolean, creator uuid, assignee uuid)
returns table (step_no integer, from_state text, to_state text, moved_at timestamptz, actor_id uuid)
language plpgsql stable as $$
declare
  slot integer := org - 2;
  salt text := org || ':' || task;
  speed double precision := case priority when 'urgent' then 0.35 when 'high' then 0.65 when 'low' then 1.5 else 1 end;
  state text := 'backlog';
  clock timestamptz := created;
  reworked boolean := false;
  target text;
  stall double precision;
  low_hours double precision;
  high_hours double precision;
  hours double precision;
  candidate timestamptz;
begin
  for step in 1..7 loop
    exit when state = 'done';
    case state
      when 'backlog' then
        target := 'todo'; stall := (array[0.07, 0.2, 0.08])[slot];
        low_hours := (array[4, 6, 3])[slot]; high_hours := (array[200, 380, 130])[slot];
      when 'todo' then
        target := 'in_progress'; stall := (array[0.06, 0.1, 0.12])[slot];
        low_hours := (array[8, 10, 6])[slot]; high_hours := (array[170, 240, 180])[slot];
      when 'in_progress' then
        target := 'review'; stall := (array[0.04, 0.05, 0.06])[slot];
        low_hours := (array[20, 24, 16])[slot]; high_hours := (array[220, 260, 220])[slot];
      else
        stall := (array[0.02, 0.03, 0.04])[slot];
        low_hours := (array[4, 4, 3])[slot]; high_hours := (array[110, 120, 90])[slot];
        if not reworked and pg_temp.seed_unit('rework:' || salt) < (array[0.14, 0.1, 0.18])[slot] then
          target := 'in_progress'; reworked := true;
        else
          target := 'done';
        end if;
    end case;
    exit when pg_temp.seed_unit('stall:' || salt || ':' || step) < stall;
    hours := (low_hours + (high_hours - low_hours) * power(pg_temp.seed_unit('hours:' || salt || ':' || step), 1.8)) * speed
      * case when state = 'in_progress' then 0.6 + coalesce(estimate, 3) / 8 when state = 'backlog' and storm then 0.3 else 1 end;
    if state = 'backlog' and pg_temp.seed_unit('quick:' || salt) < 0.35 then
      candidate := clock + (5 + 35 * pg_temp.seed_unit('minutes:' || salt)) * interval '1 minute';
    else
      candidate := greatest(pg_temp.seed_work(clock + hours * interval '1 hour', org, salt || ':' || step), clock + interval '20 minutes');
    end if;
    exit when candidate > timestamptz '2026-11-14T08:40:00Z';
    step_no := step;
    from_state := state;
    to_state := target;
    moved_at := candidate;
    actor_id := case
      when state = 'backlog' and pg_temp.seed_unit('actor:' || salt || ':' || step) < 0.6 then creator
      when target = 'done' and pg_temp.seed_unit('actor:' || salt || ':' || step) < 0.35 then pg_temp.seed_member(org, candidate, 'reviewer:' || salt)
      else coalesce(assignee, pg_temp.seed_member(org, candidate, 'mover:' || salt || ':' || step)) end;
    return next;
    state := target;
    clock := candidate;
  end loop;
end
$$;

create temporary table seed_days as
with calendar as (
  select o, d, date '2026-11-14' - d as day, extract(isodow from date '2026-11-14' - d)::integer as dow,
    1 - d / (array[100, 96, 86])[o - 2]::double precision as progress,
    pg_temp.seed_unit('day:' || o || ':' || d) as noise
  from generate_series(3, 5) o cross join generate_series(0, 100) d
  where d <= (array[100, 96, 86])[o - 2]
), shaped as (
  select o, d, day, case o
    when 3 then (array[1, 1.08, 1.05, 0.98, 0.8, 0.27, 0.21])[dow]
      * (0.82 + 0.3 * progress) * (0.72 + 0.56 * noise) * (1 + 0.12 * sin(d / 5.3 + 1))
      * case when day = date '2026-08-31' then 0.3 when day between date '2026-10-26' and date '2026-10-30' then 0.8 else 1 end
    when 4 then (case when day between date '2026-10-24' and date '2026-11-01' then array[1, 1, 1, 1, 0.95, 0.74, 0.62]
        else array[1.04, 1.06, 1, 0.97, 0.86, 0.32, 0.24] end)[dow]
      * (0.88 + 0.16 * progress) * (0.5 + noise) * (1 + 0.3 * sin(d / 8.7))
      * coalesce((array[1.2, 1.5, 2.6, 3.4, 3.8, 3.3, 2.7, 2.1, 1.9, 1.6, 1.4, 1.2])[day - date '2026-10-23' + 1], 1)
      * coalesce((array[1.7, 2.1, 1.4])[day - date '2026-09-15' + 1], 1)
    else (array[1.05, 1.1, 1.02, 0.95, 0.72, 0.24, 0.31])[dow]
      * exp(2.3 * progress) * (0.66 + 0.68 * noise) * (1 + 0.1 * sin(d / 4.1 + 2))
      * case when day = date '2026-09-07' then 0.3 when day = date '2026-10-12' then 0.55 else 1 end
  end * case when d = 0 then (array[0.3, 0.35, 0])[o - 2] else 1 end as w
  from calendar
)
select o, d, day, coalesce(lag(upto) over (partition by o order by d desc), 0) as since, upto
from (
  select o, d, day, round(600 * sum(w) over (partition by o order by d desc) / sum(w) over (partition by o))::integer as upto
  from shaped
) totals;

create temporary table seed_plan as
select t.n, t.o, t.k, s.d, s.day, s.o = 4 and s.day between date '2026-10-24' and date '2026-11-02' as storm, c.created,
  pg_temp.seed_member(t.o, c.created, 'creator:' || t.n) as creator,
  pg_temp.seed_member(t.o, c.created, 'assignee:' || t.n) as assignee,
  (array['low', 'medium', 'high', 'urgent'])[pg_temp.seed_pick(case
    when t.o = 3 then array[15, 45, 30, 10]
    when t.o = 4 and s.day between date '2026-10-24' and date '2026-11-02' then array[3, 17, 35, 45]
    when t.o = 4 then array[12, 38, 32, 18]
    else array[30, 46, 19, 5] end, pg_temp.seed_unit('priority:' || t.n))] as priority,
  (array[1, 2, 3, 5, 8, null])[pg_temp.seed_pick(case t.o
    when 3 then array[10, 25, 30, 25, 10, 3]
    when 4 then array[25, 30, 24, 14, 5, 2]
    else array[16, 30, 25, 18, 8, 6] end, pg_temp.seed_unit('estimate:' || t.n))]::numeric as estimate,
  pg_temp.seed_pick(case
    when t.o = 4 and s.day between date '2026-10-24' and date '2026-11-02' then array[4, 2, 30, 6, 3, 0, 2, 53]
    else array[20, 17, case when s.d < 20 then 10 else 2 end, 9, 15, case when s.d < 25 then 0 else 14 end,
      case when s.d < 20 then 8 else 1 end, 17] end, pg_temp.seed_unit('project:' || t.n)) as project
from (select n, (n - 1) / 600 + 1 as o, (n - 1) % 600 as k from generate_series(1201, 3000) n) t
join seed_days s on s.o = t.o and t.k >= s.since and t.k < s.upto
cross join lateral (
  select case when s.d = 0
    then timestamptz '2026-11-14T08:35:00Z' - (10 + 140 * pg_temp.seed_unit('minute:' || t.n)) * interval '1 minute'
    else ((s.day + (7.5 + 11 * (pg_temp.seed_unit('hour:' || t.n) + pg_temp.seed_unit('hour2:' || t.n)) / 2) * interval '1 hour')
      - (array[0, 1, -6])[t.o - 2] * interval '1 hour') at time zone 'UTC' end as created
) c;

create temporary table seed_moves as
select p.n, p.o, h.*
from seed_plan p
cross join lateral pg_temp.seed_history(p.o, p.k, p.created, p.priority, p.estimate, p.storm, p.creator, p.assignee) h;

create temporary table seed_state as
select p.*, coalesce(m.to_state, 'backlog') as status, coalesce(m.moved_at, p.created) as updated
from seed_plan p
left join lateral (select to_state, moved_at from seed_moves where seed_moves.n = p.n order by step_no desc limit 1) m on true;

update public.tasks t set
  title = (array['Fix', 'Design', 'Write tests for', 'Review', 'Ship', 'Investigate', 'Document',
    'Prototype', 'Refactor', 'Migrate', 'Polish', 'Measure'])[(v.k * 7) % 12 + 1] || ' ' ||
    (array[
      array['insurance card upload', 'appointment reminders', 'check-in kiosk flow', 'referral intake form',
        'lab result notifications', 'visit summary PDF', 'provider calendar sync', 'waitlist offers',
        'claim denial reasons', 'consent form signing', 'patient search', 'room assignment board',
        'telehealth waiting room', 'prescription refill requests', 'audit log export', 'clinic hours editor',
        'triage questionnaire', 'nurse handoff notes', 'billing statement layout', 'two-factor sign-in',
        'no-show follow-ups', 'interpreter requests', 'chart access alerts', 'discharge checklist',
        'Spanish translations'],
      array['feeder sensor alerts', 'work order photos', 'offline sync queue', 'outage map clusters',
        'crew dispatch board', 'meter read import', 'inspection checklist', 'transformer health score',
        'restoration estimates', 'customer outage form', 'asset barcode scan', 'storm staffing plan',
        'load forecast chart', 'substation dashboard', 'billing account merge', 'safety incident report',
        'vegetation patrol routes', 'spare parts inventory', 'SMS outage updates', 'GIS layer import',
        'shift handover notes', 'permit expiry reminders', 'pole replacement queue', 'regulator report',
        'field timesheets'],
      array['quiz builder', 'lesson templates', 'gradebook export', 'attendance sync', 'live class recording',
        'parent messages', 'course search', 'assignment rubrics', 'student onboarding emails',
        'roster import', 'late work policy', 'progress report PDF', 'content tagging', 'captioned videos',
        'teacher dashboard', 'peer review flow', 'discussion moderation', 'term calendar',
        'single sign-on', 'reading level filter', 'certificate download', 'office hours booking',
        'plagiarism warnings', 'course duplication', 'accessibility statement']
    ])[v.o - 2][(v.k * 11 + v.k / 50) % 25 + 1],
  description = (array[
    'Agree the expected behavior with the project lead and cover the empty and error states.',
    'Customers asked for this twice this month. Keep the change small and measurable.',
    'Pair with support to confirm the steps, then attach screenshots to the review.',
    'Follow the design in the project brief. Flag anything that needs a new component.',
    'Check the data with the reporting team before switching the default.',
    'Ship behind a flag first and turn it on for one team.',
    'Write down the decision and link it from the project page.',
    'Reproduce on the staging workspace and note the browser and account.'
  ])[v.k % 8 + 1],
  status = v.status,
  priority = v.priority,
  project_id = pg_temp.seed_id(3, (v.o - 1) * 8 + v.project),
  assignee_id = case
    when v.status = 'backlog' and pg_temp.seed_unit('unassigned:' || v.n) < 0.6 then null
    when v.status = 'todo' and pg_temp.seed_unit('unassigned:' || v.n) < 0.2 then null
    else v.assignee end,
  due_on = case when (v.k * 11) % 7 = 0 then null else (v.created at time zone 'UTC')::date + 5 + (v.k * 23) % 26 end,
  estimate = v.estimate,
  created_by = v.creator,
  created_at = v.created,
  updated_at = v.updated,
  completed_at = case when v.status = 'done' then (
    select max(m.moved_at) from seed_moves m where m.n = v.n and m.to_state = 'done') end
from seed_state v
where t.id = pg_temp.seed_id(4, v.n);

insert into public.task_labels (organization_id, task_id, label_id)
select organization_id, id, pg_temp.seed_id(5, ((n - 1) / 600) * 6 + (n % 6) + 1)
from public.tasks join generate_series(1, 1200) n on id = pg_temp.seed_id(4, n);

insert into public.task_labels (organization_id, task_id, label_id)
select distinct pg_temp.seed_id(1, s.o), pg_temp.seed_id(4, s.n),
  pg_temp.seed_id(5, (s.o - 1) * 6 + pg_temp.seed_pick(case
    when s.storm then array[8, 70, 2, 2, 8, 10]
    when s.o = 3 then array[25, 15, 15, 20, 15, 10]
    when s.o = 4 then array[20, 40, 8, 5, 12, 15]
    else array[25, 5, 30, 15, 15, 10] end, pg_temp.seed_unit('label:' || s.n || ':' || slot.i)))
from seed_state s
cross join generate_series(1, 2) slot(i)
where pg_temp.seed_unit('labelled:' || s.n || ':' || slot.i) < case slot.i when 1 then 0.9 else (array[0.35, 0.25, 0.42])[s.o - 2] end;

insert into public.comments (id, organization_id, task_id, author_id, body, created_at, updated_at)
select pg_temp.seed_id(6, (n - 1) * 2 + c), t.organization_id, t.id, pg_temp.seed_id(2, ((n - 1) / 600) * 12 + c),
  (array[
    'The acceptance criteria are ready. Please check the **empty state** during review.',
    'Support confirmed the expected behavior. I added the edge cases to the handoff.',
    'The latest prototype is ready for review. Keyboard navigation is included.',
    'We reproduced the issue with a new workspace. The recovery flow needs a clearer message.',
    'The dependency is available now. This can move forward in the next planning session.',
    'Checked the copy with the customer team. The revised wording is more precise.',
    'The release checklist includes rollback steps and an owner for each follow-up.',
    'The data export matches the agreed fields. Please verify the date formatting.'
  ])[(n + c) % 8 + 1],
  t.created_at + c * interval '4 hours', t.created_at + c * interval '4 hours'
from public.tasks t join generate_series(1, 1200) n on t.id = pg_temp.seed_id(4, n)
cross join generate_series(1, 2) c;

insert into public.comments (id, organization_id, task_id, author_id, body, created_at, updated_at)
select pg_temp.seed_id(6, 2400 + row_number() over (order by w.n, w.c)::integer), pg_temp.seed_id(1, w.o), pg_temp.seed_id(4, w.n),
  case when w.c = 1 and w.assignee is not null and pg_temp.seed_unit('own:' || w.n) < 0.55 then w.assignee
    else pg_temp.seed_member(w.o, w.posted, 'author:' || w.n || ':' || w.c) end,
  (array[
    'Picked this up. I will share a draft in the project channel tomorrow.',
    'The edge case with an empty list still shows the old message. Can you check?',
    'Looks good on staging. I left two small copy suggestions inline.',
    'Blocked on the API change. Moving this back until it lands.',
    'Support confirmed the steps. Two customers are waiting on this one.',
    'Added the screenshots from the review. Keyboard navigation works now.',
    'Can we split this? The second half needs a design pass first.',
    'Merged. Watching the error rate for the next day before closing.',
    'The numbers match the export now. Thanks for the quick fix.',
    'I could not reproduce this on my account. Which workspace was it?',
    'Moved the due date to next week so it ships with the release.',
    'Reviewed with the lead. Approved with one follow-up task.',
    'Scheduled this for the next sprint and added it to the board.',
    'The customer sent more details. I attached their export here.',
    'Paired on this today. Only the error copy is left.',
    'Updated the checklist. Waiting on one more approval.'
  ])[floor(16 * pg_temp.seed_unit('body:' || w.n || ':' || w.c))::integer + 1],
  w.posted, w.posted
from (
  select s.n, s.o, t.assignee_id as assignee, c,
    pg_temp.seed_work(s.created + (c - 1 + pg_temp.seed_unit('comment:' || s.n || ':' || c)) / v.total * v.span,
      s.o, 'comment:' || s.n || ':' || c) as posted
  from seed_state s
  join public.tasks t on t.id = pg_temp.seed_id(4, s.n)
  cross join lateral (
    select least(5, floor((case s.status when 'backlog' then 0.3 when 'todo' then 0.7 when 'in_progress' then 1.4
        when 'review' then 1.9 else 2.1 end) * (array[1.25, 0.9, 1.35])[s.o - 2] * (0.35 + 1.3 * pg_temp.seed_unit('comments:' || s.n))
        + 1.4 * pg_temp.seed_unit('chatty:' || s.n)))::integer as total,
      case when s.status = 'done' then s.updated + interval '30 hours'
        else least(timestamptz '2026-11-14T08:40:00Z', s.updated + interval '6 days') end - s.created as span
  ) v
  cross join generate_series(1, v.total) c
) w
where w.posted <= timestamptz '2026-11-14T08:40:00Z';

create temporary table seed_invitations as
select o.number as org, i, o.domain, o.founded,
  case i
    when 1 then timestamptz '2026-11-03T00:00:00Z' + pg_temp.seed_days('sent:' || o.number || ':' || i, 0, 10) * interval '1 day'
    when 3 then timestamptz '2026-09-01T00:00:00Z' + pg_temp.seed_days('sent:' || o.number || ':' || i, 0, 40) * interval '1 day'
    when 4 then timestamptz '2026-09-05T00:00:00Z' + pg_temp.seed_days('sent:' || o.number || ':' || i, 0, 35) * interval '1 day'
  end + ((array[13, 8, 8, 7, 14])[o.number] + pg_temp.seed_days('sent-hour:' || o.number || ':' || i, 0, 8)) * interval '1 hour'
    + pg_temp.seed_days('sent-minute:' || o.number || ':' || i, 0, 59) * interval '1 minute' as sent,
  (select joined from seed_people where number = (o.number - 1) * 12 + 3) as accepted
from seed_organizations o cross join generate_series(1, 4) i;

update seed_invitations set sent = greatest(founded + interval '1 hour',
  accepted - (6 + pg_temp.seed_days('lead:' || org, 0, 40)) * interval '1 hour')
where i = 2;

insert into public.invitations (id, organization_id, email, role, token_hash, status, expires_at, invited_by, accepted_by, accepted_at, created_at)
select pg_temp.seed_id(7, (v.org - 1) * 4 + v.i), pg_temp.seed_id(1, v.org),
  case when v.i = 2 then (select email from seed_people where number = (v.org - 1) * 12 + 3)
    else (array['alex.rivera', 'jamie.ellis', 'robin.moss', 'taylor.bell', 'dana.whitfield', 'marco.bianchi',
      'sana.qureshi', 'lukas.brandt', 'ines.carvalho', 'owen.price', 'chiara.ferri', 'nikhil.verma',
      'grace.oduya', 'tomas.novak', 'eva.lindqvist'])[(v.org - 1) * 3 + (array[1, 0, 2, 3])[v.i]]
      || '@' || v.domain || '.test' end,
  (array['member', 'viewer', 'member', 'viewer'])[v.i],
  encode(extensions.digest('teamflow-seed-invitation-' || v.org || '-' || v.i, 'sha256'), 'hex'),
  (array['pending', 'accepted', 'revoked', 'expired'])[v.i],
  v.sent + (case when v.i = 4 then 7 else 14 end) * interval '1 day',
  pg_temp.seed_id(2, (v.org - 1) * 12 + 1),
  case when v.i = 2 then pg_temp.seed_id(2, (v.org - 1) * 12 + 3) end,
  case when v.i = 2 then v.accepted end,
  v.sent
from seed_invitations v;

insert into public.invitations (id, organization_id, email, role, token_hash, status, expires_at, invited_by, created_at)
select pg_temp.seed_id(7, 20 + (o.number - 3) * 2 + i), pg_temp.seed_id(1, o.number),
  (array['priya.nair', 'tom.becker', 'hannah.weiss', 'jonas.berg', 'amelia.ross', 'diego.alvarez'])[(o.number - 3) * 2 + i]
    || '@' || o.domain || '.test', (array['member', 'viewer'])[i],
  encode(extensions.digest('teamflow-seed-invitation-' || o.number || '-extra-' || i, 'sha256'), 'hex'),
  'pending', w.sent + interval '14 days', pg_temp.seed_id(2, (o.number - 1) * 12 + 1), w.sent
from seed_organizations o cross join generate_series(1, 2) i
cross join lateral (
  select timestamptz '2026-11-06T00:00:00Z' + pg_temp.seed_days('extra:' || o.number || ':' || i, 0, 7) * interval '1 day'
    + ((array[13, 8, 8, 7, 14])[o.number] + pg_temp.seed_days('extra-hour:' || o.number || ':' || i, 0, 8)) * interval '1 hour'
    + pg_temp.seed_days('extra-minute:' || o.number || ':' || i, 0, 59) * interval '1 minute' as sent
) w
where o.number >= 3;

insert into public.activity_log (organization_id, actor_id, action, payload, created_at)
select organization_id, created_by, 'tasks.insert', jsonb_build_object('id', id), created_at from public.tasks order by id;
insert into public.activity_log (organization_id, actor_id, action, payload, created_at)
select organization_id, author_id, 'comments.insert', jsonb_build_object('id', id, 'task_id', task_id), created_at from public.comments order by id;

insert into public.activity_log (organization_id, actor_id, action, payload, created_at)
select pg_temp.seed_id(1, o), actor_id, 'task.status_changed',
  jsonb_build_object('task_id', pg_temp.seed_id(4, n), 'from', from_state, 'to', to_state), moved_at
from seed_moves
order by moved_at, n, step_no;

insert into public.monthly_usage (organization_id, month, tasks_created, comments_created, transitions)
select organization_id, date_trunc('month', created_at at time zone 'UTC')::date,
  count(*) filter (where action = 'tasks.insert'), count(*) filter (where action = 'comments.insert'),
  count(*) filter (where action = 'task.status_changed')
from public.activity_log group by organization_id, date_trunc('month', created_at at time zone 'UTC')::date;
commit;
