-- Account removal through Amplify Auth must also erase the owner's workspace.
-- Existing records are validated by PostgreSQL. No rows are changed on migration.
alter table public.restaurants
  add constraint restaurants_auth_owner_fkey foreign key (owner_id)
  references auth."user"(id) on delete cascade;

alter table public.entries
  drop constraint entries_owner_id_fkey,
  add constraint entries_owner_id_fkey foreign key (owner_id)
  references public.restaurants(owner_id) on delete cascade;
