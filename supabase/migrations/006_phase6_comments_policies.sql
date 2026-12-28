-- Phase 6: Harden comments RLS (author-scoped writes) and attach audit trigger.
-- Preserves migrations 001–005 unchanged.

drop policy if exists comments_all on public.comments;
drop policy if exists comments_select on public.comments;
drop policy if exists comments_insert on public.comments;
drop policy if exists comments_update on public.comments;
drop policy if exists comments_delete on public.comments;

create policy comments_select on public.comments
  for select to authenticated
  using (auth.uid() is not null);

create policy comments_insert on public.comments
  for insert to authenticated
  with check (
    auth.uid() is not null
    and author_id = auth.uid()
  );

create policy comments_update on public.comments
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

create policy comments_delete on public.comments
  for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

drop trigger if exists audit_comments on public.comments;
create trigger audit_comments
  after insert or update or delete on public.comments
  for each row execute procedure public.write_audit_log();
