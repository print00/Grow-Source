-- Together with unique(owner_id,batch,line), limit a statement to 2,000 rows.
-- Short legacy batch labels remain readable and editable.
alter table public.entries
  add constraint grow_import_line check (line between 0 and 1999),
  add constraint grow_batch_length check (octet_length(batch) between 1 and 64),
  add constraint grow_posted_finite check (isfinite(posted));

-- New imports must supply the same fingerprint format as both Grow clients.
alter policy add_entries on public.entries to authenticated
  with check (owner_id = (select auth.uid()) and batch ~ '^[0-9a-f]{64}$');
revoke all on public.entries, public.restaurants from public, anon;
