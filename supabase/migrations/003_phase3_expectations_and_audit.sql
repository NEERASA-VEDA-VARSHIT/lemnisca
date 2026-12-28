-- Phase 3: Expectation scope uniqueness constraints, upsert helper, and Postgres audit triggers.
-- Preserves 001_initial.sql and 002_phase2_policies_and_rpc.sql unchanged.

-- 1. Safe uniqueness constraints for experiment-wide vs sample-level expectations
create unique index if not exists expectations_exp_unique
  on public.expectations (experiment_id, measurement_id)
  where sample_id is null;

create unique index if not exists expectations_sample_unique
  on public.expectations (experiment_id, sample_id, measurement_id)
  where sample_id is not null;

-- 2. Transaction-safe upsert for expectations (handles partial unique indexes cleanly)
create or replace function public.set_expectation(
  p_experiment_id uuid,
  p_sample_id uuid,
  p_measurement_id uuid,
  p_needed boolean,
  p_contact_id uuid default null
)
returns public.expectations
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row public.expectations;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_sample_id is null then
    insert into public.expectations (experiment_id, sample_id, measurement_id, needed, contact_id)
    values (p_experiment_id, null, p_measurement_id, p_needed, p_contact_id)
    on conflict (experiment_id, measurement_id) where sample_id is null
    do update set
      needed = excluded.needed,
      contact_id = excluded.contact_id
    returning * into v_row;
  else
    insert into public.expectations (experiment_id, sample_id, measurement_id, needed, contact_id)
    values (p_experiment_id, p_sample_id, p_measurement_id, p_needed, p_contact_id)
    on conflict (experiment_id, sample_id, measurement_id) where sample_id is not null
    do update set
      needed = excluded.needed,
      contact_id = excluded.contact_id
    returning * into v_row;
  end if;

  return v_row;
end;
$$;

revoke all on function public.set_expectation(uuid, uuid, uuid, boolean, uuid) from public;
grant execute on function public.set_expectation(uuid, uuid, uuid, boolean, uuid) to authenticated;

-- 3. Immutable append-only audit trigger function (written by triggers only)
create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_record_id uuid;
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'INSERT' then
    v_record_id := new.id;
    v_old := null;
    v_new := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_record_id := new.id;
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_record_id := old.id;
    v_old := to_jsonb(old);
    v_new := null;
  end if;

  insert into public.audit_log (table_name, record_id, old, new, user_id, at)
  values (tg_table_name, v_record_id, v_old, v_new, auth.uid(), now());

  return coalesce(new, old);
end;
$$;

-- Attach audit triggers to core lab & config tables
drop trigger if exists audit_projects on public.projects;
create trigger audit_projects
  after insert or update or delete on public.projects
  for each row execute procedure public.write_audit_log();

drop trigger if exists audit_experiments on public.experiments;
create trigger audit_experiments
  after insert or update or delete on public.experiments
  for each row execute procedure public.write_audit_log();

drop trigger if exists audit_samples on public.samples;
create trigger audit_samples
  after insert or update or delete on public.samples
  for each row execute procedure public.write_audit_log();

drop trigger if exists audit_results on public.results;
create trigger audit_results
  after insert or update or delete on public.results
  for each row execute procedure public.write_audit_log();

drop trigger if exists audit_expectations on public.expectations;
create trigger audit_expectations
  after insert or update or delete on public.expectations
  for each row execute procedure public.write_audit_log();

drop trigger if exists audit_measurements on public.measurements;
create trigger audit_measurements
  after insert or update or delete on public.measurements
  for each row execute procedure public.write_audit_log();

drop trigger if exists audit_profiles on public.profiles;
create trigger audit_profiles
  after insert or update or delete on public.profiles
  for each row execute procedure public.write_audit_log();
