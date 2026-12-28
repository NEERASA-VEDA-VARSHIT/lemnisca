-- Phase 2: Restrict member deletes on core lab tables & provide atomic primary-result RPCs.
-- Does not modify 001_initial.sql; audit triggers remain in Phase 3.

-- 1. Replace _all policies on projects, experiments, samples, results so members cannot DELETE.
drop policy if exists projects_all on public.projects;
create policy projects_select on public.projects
  for select to authenticated using (auth.uid() is not null);
create policy projects_insert on public.projects
  for insert to authenticated with check (auth.uid() is not null);
create policy projects_update on public.projects
  for update to authenticated using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists experiments_all on public.experiments;
create policy experiments_select on public.experiments
  for select to authenticated using (auth.uid() is not null);
create policy experiments_insert on public.experiments
  for insert to authenticated with check (auth.uid() is not null);
create policy experiments_update on public.experiments
  for update to authenticated using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists samples_all on public.samples;
create policy samples_select on public.samples
  for select to authenticated using (auth.uid() is not null);
create policy samples_insert on public.samples
  for insert to authenticated with check (auth.uid() is not null);
create policy samples_update on public.samples
  for update to authenticated using (auth.uid() is not null) with check (auth.uid() is not null);

drop policy if exists results_all on public.results;
create policy results_select on public.results
  for select to authenticated using (auth.uid() is not null);
create policy results_insert on public.results
  for insert to authenticated with check (auth.uid() is not null);
create policy results_update on public.results
  for update to authenticated using (auth.uid() is not null) with check (auth.uid() is not null);

-- 2. Single-transaction RPC to insert/confirm results and atomically swap is_primary.
create or replace function public.confirm_results(
  p_items jsonb,
  p_upload_id uuid default null
)
returns setof public.results
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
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

-- 3. Single-transaction RPC to switch which existing result is primary for a cell.
create or replace function public.set_primary_result(p_result_id uuid)
returns public.results
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_target public.results;
  v_updated public.results;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_target
  from public.results
  where id = p_result_id;

  if not found then
    raise exception 'Result not found';
  end if;

  update public.results
  set is_primary = false
  where sample_id = v_target.sample_id
    and measurement_id = v_target.measurement_id
    and is_primary = true
    and id <> p_result_id;

  update public.results
  set is_primary = true
  where id = p_result_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.confirm_results(jsonb, uuid) from public;
grant execute on function public.confirm_results(jsonb, uuid) to authenticated;

revoke all on function public.set_primary_result(uuid) from public;
grant execute on function public.set_primary_result(uuid) to authenticated;
