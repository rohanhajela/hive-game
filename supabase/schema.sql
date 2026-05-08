create table if not exists rooms (
  id bigint generated always as identity primary key,
  code text unique not null,
  settings jsonb not null default '{}',
  players jsonb not null default '{"W":null,"B":null}',
  moves jsonb not null default '[]',
  status text not null default 'lobby',
  turn text not null default 'W',
  winner text,
  undo_request jsonb,
  draw_offer jsonb,
  rematch_request jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table rooms enable row level security;

drop policy if exists "public rooms read" on rooms;
drop policy if exists "public rooms insert" on rooms;
drop policy if exists "public rooms update" on rooms;
drop policy if exists "public rooms delete" on rooms;

create policy "public rooms read" on rooms for select using (true);
create policy "public rooms insert" on rooms for insert with check (true);
create policy "public rooms update" on rooms for update using (true) with check (true);
create policy "public rooms delete" on rooms for delete using (true);

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists rooms_set_updated_at on rooms;
create trigger rooms_set_updated_at
before update on rooms
for each row
execute function set_updated_at();

create index if not exists rooms_code_idx on rooms(code);
create index if not exists rooms_updated_at_idx on rooms(updated_at);

alter publication supabase_realtime add table rooms;

-- Usage-minimal cleanup: run manually, or schedule with pg_cron if your project enables it.
-- delete from rooms where updated_at < now() - interval '14 days';
