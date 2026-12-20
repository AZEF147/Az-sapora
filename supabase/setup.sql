create table if not exists public.saboura_state (
  device_id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.saboura_state enable row level security;

drop policy if exists "allow saboura device read" on public.saboura_state;
create policy "allow saboura device read"
  on public.saboura_state
  for select
  to anon, authenticated
  using (true);

drop policy if exists "allow saboura device upsert" on public.saboura_state;
create policy "allow saboura device upsert"
  on public.saboura_state
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "allow saboura device update" on public.saboura_state;
create policy "allow saboura device update"
  on public.saboura_state
  for update
  to anon, authenticated
  using (true)
  with check (true);
