-- Lab Data Tracker (demo v0) - Initial schema and RLS
-- All timestamps stored in UTC (timestamptz), displayed in IST in the UI.

create extension if not exists pgcrypto;

-- 1. Tables (matching CLAUDE.md Section 7)
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  role text not null default 'member' check (role in ('admin', 'member'))
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  created_by uuid references profiles,
  created_at timestamptz default now()
);

create sequence experiment_no;

create table experiments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects,
  code text not null unique default 'E' || lpad(nextval('experiment_no')::text, 3, '0'),
  name text not null,
  owner_id uuid references profiles,
  human_summary text,
  created_at timestamptz default now()
);

create table samples (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references experiments,
  label text not null,
  vessel text,
  sampled_at timestamptz,
  extra jsonb not null default '{}',
  unique (experiment_id, label)
);

create table measurements (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text,
  aliases text[] not null default '{}',
  contact_id uuid references profiles,
  due_hours int not null default 24
);

create table uploads (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references experiments,
  path text not null,
  filename text not null,
  mime text,
  sha256 text,
  uploader_id uuid references profiles,
  state text not null default 'stored'
    check (state in ('stored', 'reading', 'needs_review', 'confirmed', 'unsorted', 'failed')),
  error text,
  created_at timestamptz default now()
);

create table suggestions (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references uploads,
  payload jsonb not null,
  model text,
  created_at timestamptz default now()
);

create table results (
  id uuid primary key default gen_random_uuid(),
  sample_id uuid not null references samples,
  measurement_id uuid not null references measurements,
  raw_value numeric,
  dilution numeric not null default 1,
  value numeric,
  value_text text,
  unit text,
  upload_id uuid references uploads,
  is_primary boolean not null default true,
  flagged boolean not null default false,
  extra jsonb not null default '{}',
  created_by uuid references profiles,
  created_at timestamptz default now()
);

create unique index one_primary on results (sample_id, measurement_id) where is_primary;

create table expectations (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references experiments,
  sample_id uuid references samples,
  measurement_id uuid not null references measurements,
  needed boolean not null default true,
  contact_id uuid references profiles
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references experiments,
  result_id uuid references results,
  author_id uuid references profiles,
  body text not null,
  created_at timestamptz default now()
);

create table summaries (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references experiments,
  sentences jsonb not null,
  model text,
  stale boolean not null default false,
  created_at timestamptz default now()
);

create table audit_log (
  id bigserial primary key,
  table_name text,
  record_id uuid,
  old jsonb,
  new jsonb,
  user_id uuid,
  at timestamptz default now()
);

-- 2. Auth & Immutability Helpers
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid();
$$;

-- Sync invited/created auth.users into profiles with default role 'member'
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(coalesce(new.email, 'member'), '@', 1)),
    'member'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Rule 1: Upload original metadata (path, filename, mime, sha256, experiment_id, uploader_id) is immutable
create or replace function public.guard_upload_immutable()
returns trigger
language plpgsql
as $$
begin
  if new.experiment_id is distinct from old.experiment_id
     or new.path is distinct from old.path
     or new.filename is distinct from old.filename
     or new.mime is distinct from old.mime
     or new.sha256 is distinct from old.sha256
     or new.uploader_id is distinct from old.uploader_id then
    raise exception 'Original upload metadata is immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists uploads_immutable_meta on public.uploads;
create trigger uploads_immutable_meta
  before update on public.uploads
  for each row execute procedure public.guard_upload_immutable();

-- 3. Enable RLS on all tables (signed-out users see nothing)
alter table profiles enable row level security;
alter table projects enable row level security;
alter table experiments enable row level security;
alter table samples enable row level security;
alter table measurements enable row level security;
alter table uploads enable row level security;
alter table suggestions enable row level security;
alter table results enable row level security;
alter table expectations enable row level security;
alter table comments enable row level security;
alter table summaries enable row level security;
alter table audit_log enable row level security;

-- profiles: signed-in read; admins manage all; members can update only their own name (never role)
create policy profiles_select on profiles
  for select to authenticated
  using (auth.uid() is not null);

create policy profiles_insert_admin on profiles
  for insert to authenticated
  with check (public.is_admin());

create policy profiles_update_admin on profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy profiles_update_self_name on profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id and role = public.my_role());

-- measurements: signed-in read; admins only create/update/delete
create policy measurements_select on measurements
  for select to authenticated
  using (auth.uid() is not null);

create policy measurements_insert_admin on measurements
  for insert to authenticated
  with check (public.is_admin());

create policy measurements_update_admin on measurements
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy measurements_delete_admin on measurements
  for delete to authenticated
  using (public.is_admin());

-- audit_log: signed-in read only; written by triggers only (no client insert/update/delete)
create policy audit_log_select on audit_log
  for select to authenticated
  using (auth.uid() is not null);

-- uploads: signed-in read, insert, update (state/error only via trigger); no delete
create policy uploads_select on uploads
  for select to authenticated
  using (auth.uid() is not null);

create policy uploads_insert on uploads
  for insert to authenticated
  with check (auth.uid() is not null);

create policy uploads_update on uploads
  for update to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

-- Lab data tables: signed-in members read and write
create policy projects_all on projects
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create policy experiments_all on experiments
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create policy samples_all on samples
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create policy suggestions_all on suggestions
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create policy results_all on results
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create policy expectations_all on expectations
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create policy comments_all on comments
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

create policy summaries_all on summaries
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

-- 4. Private Storage bucket for original uploads (10 MB limit, immutable originals)
insert into storage.buckets (id, name, public, file_size_limit)
values ('uploads', 'uploads', false, 10485760)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760;

drop policy if exists uploads_bucket_select on storage.objects;
create policy uploads_bucket_select on storage.objects
  for select to authenticated
  using (bucket_id = 'uploads' and auth.uid() is not null);

drop policy if exists uploads_bucket_insert on storage.objects;
create policy uploads_bucket_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'uploads' and auth.uid() is not null);
