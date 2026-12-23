create table public.restaurants (
  owner_id text primary key default auth.uid(),
  name text not null check (length(trim(name)) between 1 and 120),
  kind text not null check (length(trim(kind)) between 1 and 80)
);
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references public.restaurants(owner_id),
  posted date not null,
  vendor text not null check (length(vendor) between 1 and 300),
  description text not null check (length(description) <= 1000),
  cents bigint not null check (abs(cents) <= 100000000000),
  category text not null check (category in ('Revenue','Food & beverage','Labor','Rent','Delivery fees','Utilities','Other operating')),
  confidence text not null check (confidence in ('high','medium','low')),
  batch text not null,
  line integer not null,
  unique(owner_id,batch,line)
);
create index entries_period on public.entries(owner_id,posted,id);
alter table public.restaurants enable row level security;
alter table public.entries enable row level security;
create policy read_restaurant on public.restaurants for select to authenticated using (owner_id = (select auth.uid()));
create policy create_restaurant on public.restaurants for insert to authenticated with check (owner_id = (select auth.uid()));
create policy read_entries on public.entries for select to authenticated using (owner_id = (select auth.uid()));
create policy add_entries on public.entries for insert to authenticated with check (owner_id = (select auth.uid()));
create policy review_entries on public.entries for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant select, insert on public.restaurants to authenticated;
grant select, insert, update(category,confidence) on public.entries to authenticated;
