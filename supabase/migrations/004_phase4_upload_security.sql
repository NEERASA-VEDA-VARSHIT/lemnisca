-- Phase 4: 5 MB upload security, uploading state, size_bytes, tightened RLS,
-- storage path restriction, upload audit trigger, and idempotent confirm_results.
-- Preserves 001, 002, and 003 migration files unchanged.

-- 1. Extend uploads table with 'uploading' state and non-negative size_bytes
alter table public.uploads
  drop constraint if exists uploads_state_check;

alter table public.uploads
  add constraint uploads_state_check
  check (state in ('uploading', 'stored', 'reading', 'needs_review', 'confirmed', 'unsorted', 'failed'));

alter table public.uploads
  add column if not exists size_bytes bigint;

alter table public.uploads
  drop constraint if exists uploads_size_bytes_non_negative;

alter table public.uploads
  add constraint uploads_size_bytes_non_negative
  check (size_bytes is null or size_bytes >= 0);

-- 2. Allow sha256 and size_bytes to be set once during server finalization, then immutable
create or replace function public.guard_upload_immutable()
returns trigger
language plpgsql
as $$
begin
  if new.experiment_id is distinct from old.experiment_id
     or new.path is distinct from old.path
     or new.filename is distinct from old.filename
     or new.mime is distinct from old.mime
     or new.uploader_id is distinct from old.uploader_id then
    raise exception 'Original upload metadata is immutable';
  end if;

  if old.sha256 is not null and new.sha256 is distinct from old.sha256 then
    raise exception 'Upload sha256 is immutable once verified';
  end if;

  if old.size_bytes is not null and new.size_bytes is distinct from old.size_bytes then
    raise exception 'Upload size_bytes is immutable once verified';
  end if;

  return new;
end;
$$;

-- 3. Tighten uploads RLS: authenticated clients can read and initiate ('uploading' only),
--    but cannot directly update state, error, sha256, or size_bytes.
drop policy if exists uploads_insert on public.uploads;
create policy uploads_insert on public.uploads
  for insert to authenticated
  with check (
    auth.uid() is not null
    and uploader_id = auth.uid()
    and state = 'uploading'
  );

drop policy if exists uploads_update on public.uploads;

-- 4. Tighten suggestions RLS: authenticated read-only; only trusted server writes
drop policy if exists suggestions_all on public.suggestions;
drop policy if exists suggestions_select on public.suggestions;
create policy suggestions_select on public.suggestions
  for select to authenticated
  using (auth.uid() is not null);

-- 5. Restrict Storage bucket to 5 MB and require matching 'uploading' row for INSERT
insert into storage.buckets (id, name, public, file_size_limit)
values ('uploads', 'uploads', false, 5242880)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880;

drop policy if exists uploads_bucket_insert on storage.objects;
create policy uploads_bucket_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'uploads'
    and auth.uid() is not null
    and exists (
      select 1
      from public.uploads u
      where u.path = name
        and u.uploader_id = auth.uid()
        and u.state = 'uploading'
    )
  );

-- 6. Audit trigger on uploads
drop trigger if exists audit_uploads on public.uploads;
create trigger audit_uploads
  after insert or update or delete on public.uploads
  for each row execute procedure public.write_audit_log();

-- 7. Make confirm_results idempotent for p_upload_id and compatible with tightened uploads RLS
create or replace function public.confirm_results(
  p_items jsonb,
  p_upload_id uuid default null
)
returns setof public.results
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_upload_state text;
  v_item jsonb;
  v_sample_id uuid;
  v_measurement_id uuid;
  v_raw numeric;
  v_dilution numeric;
  v_value numeric;
  v_value_text text;
  v_unit text;
  v_item_upload_id uuid;
  v_is_primary boolean;
  v_flagged boolean;
  v_extra jsonb;
  v_inserted public.results;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_upload_id is not null then
    select state into v_upload_state
    from public.uploads
    where id = p_upload_id
    for update;

    if not found then
      raise exception 'Upload not found';
    end if;

    if v_upload_state = 'confirmed' then
      return query
      select *
      from public.results
      where upload_id = p_upload_id
      order by created_at asc;
      return;
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'p_items must be a non-empty JSON array';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_sample_id := (v_item ->> 'sample_id')::uuid;
    v_measurement_id := (v_item ->> 'measurement_id')::uuid;
    v_raw := nullif(v_item ->> 'raw_value', '')::numeric;
    v_dilution := coalesce(nullif(v_item ->> 'dilution', '')::numeric, 1);
    v_value := case
      when v_item ? 'value' and nullif(v_item ->> 'value', '') is not null then (v_item ->> 'value')::numeric
      when v_raw is not null then v_raw * v_dilution
      else null
    end;
    v_value_text := nullif(v_item ->> 'value_text', '');
    v_unit := nullif(v_item ->> 'unit', '');
    v_item_upload_id := coalesce(nullif(v_item ->> 'upload_id', '')::uuid, p_upload_id);
    v_is_primary := coalesce((v_item ->> 'is_primary')::boolean, true);
    v_flagged := coalesce((v_item ->> 'flagged')::boolean, false);
    v_extra := coalesce(v_item -> 'extra', '{}'::jsonb);

    if v_is_primary then
      update public.results
      set is_primary = false
      where sample_id = v_sample_id
        and measurement_id = v_measurement_id
        and is_primary = true;
    end if;

    insert into public.results (
      sample_id,
      measurement_id,
      raw_value,
      dilution,
      value,
      value_text,
      unit,
      upload_id,
      is_primary,
      flagged,
      extra,
      created_by
    )
    values (
      v_sample_id,
      v_measurement_id,
      v_raw,
      v_dilution,
      v_value,
      v_value_text,
      v_unit,
      v_item_upload_id,
      v_is_primary,
      v_flagged,
      v_extra,
      v_user_id
    )
    returning * into v_inserted;

    return next v_inserted;
  end loop;

  if p_upload_id is not null then
    update public.uploads
    set state = 'confirmed',
        error = null
    where id = p_upload_id;
  end if;

  return;
end;
$$;
