
create table if not exists rooms (
  id bigint generated always as identity primary key,
  code text unique not null,
  state jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table rooms enable row level security;

drop policy if exists "public rooms read" on rooms;
drop policy if exists "public rooms insert" on rooms;
drop policy if exists "public rooms update" on rooms;

create policy "public rooms read" on rooms for select using (true);
create policy "public rooms insert" on rooms for insert with check (true);
create policy "public rooms update" on rooms for update using (true) with check (true);

alter publication supabase_realtime add table rooms;

-- Usage-minimal cleanup: run manually, or schedule with pg_cron if your project enables it.
delete from rooms where updated_at < now() - interval '14 days';
