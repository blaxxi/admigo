revoke all on schema public from public;
create role anon nologin;
create role authenticated nologin;
create role authenticator login noinherit password 'teamflow-local-rest';
create role service_role login bypassrls password 'teamflow-local-seed';
create role supabase_auth_admin login password 'teamflow-local-auth';
grant anon, authenticated to authenticator;
create schema auth authorization supabase_auth_admin;
alter role supabase_auth_admin set search_path = auth, public;
grant usage on schema public to supabase_auth_admin;
grant connect on database teamflow to authenticator, service_role, supabase_auth_admin;
grant usage on schema auth to service_role;
alter default privileges for role supabase_auth_admin in schema auth
  grant all on tables to service_role;
alter default privileges for role supabase_auth_admin in schema auth
  grant all on sequences to service_role;
create schema extensions;
create extension pgcrypto with schema extensions;
grant usage on schema extensions to service_role;
create schema private;
revoke all on schema private from public;
create table private.schema_migrations (
  name text primary key,
  checksum text not null,
  applied_at timestamptz not null default now()
);
