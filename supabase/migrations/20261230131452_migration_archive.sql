-- The migration archive is server-only. No student data is exposed through
-- anonymous/authenticated PostgREST access, including private login settings.
create table public.migration_runs (
  id uuid primary key,
  token_hash text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  status text not null default 'importing' check (status in ('importing','verified','cutover','cancelled')),
  created_at timestamptz not null default now()
);
create table public.migration_objects (
  run_id uuid not null references public.migration_runs(id),
  object_key text not null,
  kind text not null check (kind in ('sheet','settings','manifest','file')),
  checksum text not null,
  storage_path text not null,
  bytes bigint not null check (bytes >= 0),
  imported_at timestamptz not null default now(),
  primary key (run_id,object_key)
);
create table public.app_books (
  id text primary key,
  name text not null,
  timezone text not null,
  source_captured_at timestamptz
);
create table public.app_sheets (
  id text primary key,
  book_id text not null references public.app_books(id),
  source_sheet_id bigint not null,
  name text not null,
  revision bigint not null default 0,
  source_rows integer not null default 0,
  source_columns integer not null default 0,
  unique(book_id,source_sheet_id)
);
create table public.app_rows (
  sheet_id text not null references public.app_sheets(id),
  row_index integer not null check(row_index > 0),
  cells jsonb not null check(jsonb_typeof(cells) = 'array'),
  primary key(sheet_id,row_index)
);
create table public.app_properties (
  key text primary key,
  value text not null,
  revision bigint not null default 0
);
create table public.app_config (
  id boolean primary key default true check(id),
  value jsonb not null,
  revision bigint not null default 0
);
create table public.app_files (
  id text primary key,
  folder_id text,
  name text not null,
  mime text not null,
  bytes bigint not null default 0,
  source_modified_at timestamptz,
  storage_path text,
  checksum text,
  migrated_at timestamptz
);
create index app_files_folder_idx on public.app_files(folder_id);
create table public.app_folders (
  id text primary key,
  name text not null,
  parent_id text
);
create table public.app_change_log (
  id bigint generated always as identity primary key,
  actor text not null,
  action text not null,
  request_id uuid not null unique,
  changed_sheets text[] not null default '{}',
  created_at timestamptz not null default now()
);
do $$
declare t text;
begin
  foreach t in array array['migration_runs','migration_objects','app_books','app_sheets','app_rows','app_properties','app_config','app_files','app_folders','app_change_log'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on table public.%I from anon, authenticated',t);
    execute format('grant all on table public.%I to service_role',t);
  end loop;
end $$;
insert into storage.buckets(id,name,public,file_size_limit)
values ('classroom-private','classroom-private',false,52428800)
on conflict(id) do nothing;


