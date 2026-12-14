alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema private revoke execute on functions from public;

create function private.user_id() returns uuid
language sql stable set search_path = '' as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
$$;

create function private.valid_socials(value jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(value) <> 'array' then false else
    not exists (
      select 1 from jsonb_array_elements(value) item
      where jsonb_typeof(item) <> 'object'
        or jsonb_typeof(item -> 'network') is distinct from 'string'
        or jsonb_typeof(item -> 'url') is distinct from 'string'
        or length(item ->> 'network') not between 1 and 50
        or (item ->> 'url') !~ '^https?://[^[:space:]]+$'
        or item - array['network', 'url'] <> '{}'::jsonb
    ) end
$$;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  avatar_url text check (avatar_url ~ '^https?://[^[:space:]]+$'),
  locale text not null default 'en-US',
  timezone text not null default 'UTC',
  phones text[] not null default '{}',
  socials jsonb not null default '[]' check (private.valid_socials(socials)),
  created_at timestamptz not null default now()
);

create table public.memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index memberships_user_id_idx on public.memberships(user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  role text not null check (role in ('owner', 'member', 'viewer')),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null,
  invited_by uuid default private.user_id() references public.profiles(id) on delete set null,
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'accepted') = (accepted_at is not null))
);
create index invitations_organization_id_idx on public.invitations(organization_id);
create unique index invitations_pending_email_idx on public.invitations(organization_id, email) where status = 'pending';

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  description text not null default '',
  status text not null default 'planned' check (status in ('planned', 'active', 'paused', 'done')),
  lead_id uuid,
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, lead_id) references public.memberships(organization_id, user_id) on delete set null (lead_id),
  check (ends_on >= starts_on)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  project_id uuid not null,
  title text not null check (length(trim(title)) between 1 and 200),
  description text not null default '',
  status text not null default 'backlog' check (status in ('backlog', 'todo', 'in_progress', 'review', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  assignee_id uuid,
  due_on date,
  estimate numeric(6,2) check (estimate >= 0),
  created_by uuid default private.user_id() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, project_id) references public.projects(organization_id, id) on delete cascade,
  foreign key (organization_id, assignee_id) references public.memberships(organization_id, user_id) on delete set null (assignee_id)
);
create index tasks_project_id_idx on public.tasks(project_id);
create index tasks_organization_status_idx on public.tasks(organization_id, status);
create index tasks_organization_created_idx on public.tasks(organization_id, created_at);
create index tasks_assignee_idx on public.tasks(organization_id, assignee_id);

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  color text not null check (color ~ '^#[a-fA-F0-9]{6}$'),
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.task_labels (
  organization_id uuid not null,
  task_id uuid not null,
  label_id uuid not null,
  primary key (task_id, label_id),
  foreign key (organization_id, task_id) references public.tasks(organization_id, id) on delete cascade,
  foreign key (organization_id, label_id) references public.labels(organization_id, id) on delete cascade
);
create index task_labels_label_idx on public.task_labels(organization_id, label_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null,
  author_id uuid not null default private.user_id() references public.profiles(id),
  body text not null check (length(trim(body)) between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, task_id) references public.tasks(organization_id, id) on delete cascade
);
create index comments_task_idx on public.comments(organization_id, task_id);

create table public.activity_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now()
);
create index activity_log_organization_created_idx on public.activity_log(organization_id, created_at);

create table public.subscriptions (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'team', 'business')),
  seats integer not null default 15 check (seats between 1 and 10000),
  created_at timestamptz not null default now()
);

create table public.monthly_usage (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  tasks_created bigint not null default 0 check (tasks_created >= 0),
  comments_created bigint not null default 0 check (comments_created >= 0),
  transitions bigint not null default 0 check (transitions >= 0),
  primary key (organization_id, month)
);
